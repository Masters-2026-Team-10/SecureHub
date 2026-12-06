"""Focused tests for the platform API request controls."""

import asyncio
import contextlib
import json

import pytest

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from backend.app.middleware import (
    CsrfProtectionMiddleware,
    RateLimitMiddleware,
)
from backend.domains.authentication import routes as auth_routes
from backend.domains.authentication import auth_service
from backend.shared.securehub.config import Settings
from backend.shared.securehub.security import csrf_token_for_session, csrf_token_valid


def _scope(path="/api/v1/openapi-status", method="GET", headers=None, client="203.0.113.9"):
    return {
        "type": "http",
        "path": path,
        "method": method,
        "headers": [(key.encode(), value.encode()) for key, value in (headers or [])],
        "client": (client, 1234),
    }


def _run(app, scope):
    sent = []

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        sent.append(message)

    asyncio.run(app(scope, receive, send))
    return sent


async def _ok_app(scope, receive, send):
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": b""})


def _body(sent):
    return json.loads(sent[-1]["body"])["detail"]


def _header(scope, name):
    for key, value in scope.get("headers") or []:
        if key.decode("latin-1").lower() == name:
            return value.decode("latin-1")
    return None


@pytest.fixture(autouse=True)
def _patch_resolve_actor(monkeypatch):
    """Make rate-limit tests independent of database availability."""

    def resolve_actor(credential, db, auth_provider):
        return (1, f"{credential}@example.com", credential)

    monkeypatch.setattr("backend.app.middleware.resolve_actor", resolve_actor)


def test_rate_limit_rejects_requests_over_the_configured_allowance():
    limiter = RateLimitMiddleware(
        _ok_app, limit=2, window_seconds=60, trusted_proxy_ips=frozenset()
    )
    assert _run(limiter, _scope())[0]["status"] == 200
    assert _run(limiter, _scope())[0]["status"] == 200
    rejected = _run(limiter, _scope())
    headers = dict(rejected[0]["headers"])
    assert rejected[0]["status"] == 429
    assert 1 <= int(headers[b"retry-after"]) <= 60
    assert "rate limit" in _body(rejected).lower()


def test_rate_limit_window_resets(monkeypatch):
    clock = {"now": 1000.0}
    limiter = RateLimitMiddleware(
        _ok_app,
        limit=1,
        window_seconds=30,
        trusted_proxy_ips=frozenset(),
        clock=lambda: clock["now"],
    )
    assert _run(limiter, _scope())[0]["status"] == 200
    assert _run(limiter, _scope())[0]["status"] == 429
    clock["now"] += 30
    assert _run(limiter, _scope())[0]["status"] == 200


def test_rate_limit_counts_each_session_credential_separately():
    limiter = RateLimitMiddleware(
        _ok_app, limit=1, window_seconds=60, trusted_proxy_ips=frozenset()
    )
    alice = _scope(headers=[("cookie", "securehub_session=alice-token")])
    bob = _scope(headers=[("cookie", "securehub_session=bob-token")])
    assert _run(limiter, alice)[0]["status"] == 200
    assert _run(limiter, bob)[0]["status"] == 200
    assert _run(limiter, alice)[0]["status"] == 429


def test_rate_limit_accepts_bearer_token_as_the_caller_key():
    limiter = RateLimitMiddleware(
        _ok_app, limit=1, window_seconds=60, trusted_proxy_ips=frozenset()
    )
    token = _scope(headers=[("authorization", "Bearer cli-token")])
    other = _scope(headers=[("authorization", "Bearer other-token")])
    assert _run(limiter, token)[0]["status"] == 200
    assert _run(limiter, other)[0]["status"] == 200
    assert _run(limiter, token)[0]["status"] == 429


def test_rate_limit_uses_the_truncated_proxy_chain_address():
    limiter = RateLimitMiddleware(
        _ok_app, limit=1, window_seconds=60, trusted_proxy_ips=frozenset()
    )
    # The immediate peer is the container-network proxy and the rightmost hop is
    # the address it observed; a client-supplied prefix is ignored.
    first = _scope(headers=[("x-forwarded-for", "198.51.100.7, 203.0.113.9")], client="172.18.0.2")
    spoofed = _scope(headers=[("x-forwarded-for", "198.51.100.8, 203.0.113.9")], client="172.18.0.2")
    assert _header(first, "x-forwarded-for") == "198.51.100.7, 203.0.113.9"
    assert _run(limiter, first)[0]["status"] == 200
    assert _run(limiter, spoofed)[0]["status"] == 429


def test_rate_limit_ignores_forwarded_addresses_from_untrusted_peers():
    limiter = RateLimitMiddleware(
        _ok_app, limit=1, window_seconds=60, trusted_proxy_ips=frozenset()
    )
    assert _run(limiter, _scope(headers=[("x-forwarded-for", "198.51.100.7")]))[0]["status"] == 200
    assert _run(limiter, _scope(headers=[("x-forwarded-for", "198.51.100.8")]))[0]["status"] == 429


def test_rate_limit_skips_non_api_paths():
    limiter = RateLimitMiddleware(
        _ok_app, limit=1, window_seconds=60, trusted_proxy_ips=frozenset()
    )
    for _ in range(3):
        assert _run(limiter, _scope(path="/health"))[0]["status"] == 200


@pytest.mark.parametrize(
    "variable",
    ["API_RATE_LIMIT_REQUESTS", "API_RATE_LIMIT_WINDOW_SECONDS"],
)
def test_invalid_rate_limit_settings_fail_fast(monkeypatch, variable):
    monkeypatch.setenv(variable, "0")
    with pytest.raises(RuntimeError, match=variable):
        Settings.from_environment()


def test_csrf_token_is_bound_to_its_session():
    token = csrf_token_for_session("session-a")
    assert token == csrf_token_for_session("session-a")
    assert token != csrf_token_for_session("session-b")
    assert csrf_token_valid("session-a", token)
    assert not csrf_token_valid("session-b", token)
    assert not csrf_token_valid("session-a", None)
    assert not csrf_token_valid(None, token)


def test_csrf_rejects_cookie_request_without_or_with_invalid_proof():
    csrf = CsrfProtectionMiddleware(_ok_app)
    cookie = [("cookie", "securehub_session=session-a")]
    missing = _run(csrf, _scope(method="POST", headers=cookie))
    assert missing[0]["status"] == 403
    assert "CSRF" in _body(missing)

    invalid = _run(
        csrf,
        _scope(method="DELETE", headers=[*cookie, ("x-csrf-token", "not-the-proof")]),
    )
    assert invalid[0]["status"] == 403


def test_csrf_accepts_matching_proof_and_lets_the_request_continue():
    csrf = CsrfProtectionMiddleware(_ok_app)
    headers = [
        ("cookie", "securehub_session=session-a"),
        ("x-csrf-token", csrf_token_for_session("session-a")),
    ]
    assert _run(csrf, _scope(method="POST", headers=headers))[0]["status"] == 200


def test_csrf_does_not_require_proof_for_safe_or_unauthenticated_requests():
    csrf = CsrfProtectionMiddleware(_ok_app)
    cookie = [("cookie", "securehub_session=session-a")]
    assert _run(csrf, _scope(method="GET", headers=cookie))[0]["status"] == 200
    assert _run(csrf, _scope(method="OPTIONS", headers=cookie))[0]["status"] == 200
    assert _run(csrf, _scope(method="POST"))[0]["status"] == 200


def test_csrf_is_not_required_for_bearer_authenticated_requests():
    csrf = CsrfProtectionMiddleware(_ok_app)
    headers = [
        ("authorization", "Bearer cli-token"),
    ]
    assert _run(csrf, _scope(method="POST", headers=headers))[0]["status"] == 200


def test_csrf_is_not_required_when_signing_in():
    csrf = CsrfProtectionMiddleware(_ok_app)
    headers = [("cookie", "securehub_session=stale-cookie")]
    assert _run(csrf, _scope(path="/api/v1/auth/login", method="POST", headers=headers))[0]["status"] == 200


def test_csrf_endpoint_returns_the_session_bound_token():
    app = FastAPI()
    auth_routes.register_routes(app)
    client = TestClient(app, raise_server_exceptions=True)

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(auth_routes, "csrf_token", lambda credential: csrf_token_for_session(str(credential)))
        response = client.get("/api/v1/auth/csrf", headers={"x-demo-user": "session-a"})

    assert response.status_code == 200
    assert response.json() == {"token": csrf_token_for_session("session-a")}


def test_csrf_token_requires_a_live_session():
    with pytest.raises(HTTPException) as missing:
        auth_service.csrf_token(None)
    assert missing.value.status_code == 401

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(auth_service, "current_user", lambda credential: (_ for _ in ()).throw(HTTPException(401, "invalid or expired session")))
        with pytest.raises(HTTPException) as expired:
            auth_service.csrf_token("session-a")
    assert expired.value.status_code == 401


def test_rate_limit_settings_default_and_override(monkeypatch):
    monkeypatch.delenv("API_RATE_LIMIT_REQUESTS", raising=False)
    monkeypatch.delenv("API_RATE_LIMIT_WINDOW_SECONDS", raising=False)
    defaults = Settings.from_environment()
    assert (defaults.rate_limit_requests, defaults.rate_limit_window_seconds) == (120, 60)

    monkeypatch.setenv("API_RATE_LIMIT_REQUESTS", "30")
    monkeypatch.setenv("API_RATE_LIMIT_WINDOW_SECONDS", "15")
    configured = Settings.from_environment()
    assert (configured.rate_limit_requests, configured.rate_limit_window_seconds) == (30, 15)


@contextlib.contextmanager
def platform_client(**env):
    """Build the composed platform app with test environment settings."""
    from backend.app.application import create_app
    from backend.shared.securehub.config import get_settings

    with pytest.MonkeyPatch.context() as patch:
        for name, value in env.items():
            patch.setenv(name, value)
        get_settings.cache_clear()
        try:
            yield TestClient(create_app())
        finally:
            get_settings.cache_clear()


def test_platform_app_rate_limits_with_cors_headers():
    with platform_client(
        API_RATE_LIMIT_REQUESTS="2",
        API_RATE_LIMIT_WINDOW_SECONDS="60",
        PUBLIC_URL="http://localhost:8080",
    ) as client:
        assert client.get("/api/v1/openapi-status").status_code == 200
        assert client.get("/api/v1/openapi-status").status_code == 200
        rejected = client.get(
            "/api/v1/openapi-status",
            headers={"Origin": "http://localhost:8080"},
        )

    assert rejected.status_code == 429
    assert int(rejected.headers["retry-after"]) >= 1
    assert rejected.json()["detail"]
    # CORS wraps the request controls, so a browser can read the rejection.
    assert rejected.headers["access-control-allow-origin"] == "http://localhost:8080"


def test_platform_app_rejects_cookie_unsafe_requests_without_proof():
    with platform_client(API_RATE_LIMIT_REQUESTS="10") as client:
        response = client.post(
            "/api/v1/auth/logout",
            headers={"cookie": "securehub_session=session-a"},
        )

    assert response.status_code == 403
    assert "CSRF" in response.json()["detail"]


def test_platform_app_accepts_valid_proof_and_bearer_requests(monkeypatch):
    from backend.domains.authentication import routes as auth_routes

    monkeypatch.setattr(auth_routes, "revoke_session", lambda credential: None)
    proof = csrf_token_for_session("session-a")

    with platform_client(API_RATE_LIMIT_REQUESTS="10") as client:
        cookie_client = client.post(
            "/api/v1/auth/logout",
            headers={
                "cookie": "securehub_session=session-a",
                "x-csrf-token": proof,
            },
        )
        bearer_client = client.post(
            "/api/v1/auth/logout",
            headers={"authorization": "Bearer cli-token"},
        )

    assert cookie_client.status_code == 204
    assert bearer_client.status_code == 204


def test_platform_app_rate_limit_runs_before_csrf_proof_check():
    with platform_client(API_RATE_LIMIT_REQUESTS="1") as client:
        first = client.post(
            "/api/v1/auth/logout",
            headers={"cookie": "securehub_session=session-a"},
        )
        second = client.post(
            "/api/v1/auth/logout",
            headers={"cookie": "securehub_session=session-a"},
        )

    assert first.status_code == 403
    assert second.status_code == 429


def test_platform_app_does_not_require_proof_for_safe_requests(monkeypatch):
    from backend.domains.authentication import routes as auth_routes

    monkeypatch.setattr(
        auth_routes,
        "current_user",
        lambda credential: ("user-1", "owner@demo.local", "Owner"),
    )

    with platform_client(API_RATE_LIMIT_REQUESTS="10") as client:
        response = client.get(
            "/api/v1/auth/me",
            headers={"cookie": "securehub_session=session-a"},
        )

    # The safe request reaches the domain route without CSRF proof.
    assert response.status_code == 200
    assert response.json()["email"] == "owner@demo.local"


def test_rate_limit_tracks_a_bounded_number_of_callers():
    limiter = RateLimitMiddleware(
        _ok_app,
        limit=5,
        window_seconds=60,
        trusted_proxy_ips=frozenset(),
        max_callers=2,
    )
    for index in range(6):
        scope = _scope(client=f"203.0.113.{index}")
        assert _run(limiter, scope)[0]["status"] == 200

    assert len(limiter._counters) <= 2
