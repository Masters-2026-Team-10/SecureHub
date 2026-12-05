import asyncio

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.app.middleware import RateLimitMiddleware
from backend.shared.securehub.config import Settings, get_settings


@pytest.fixture(autouse=True)
def _patch_resolve_actor(monkeypatch):
    """Make rate-limit tests independent of database availability."""

    def resolve_actor(credential, db, auth_provider, demo_enabled):
        return (1, f"{credential}@example.com", credential)

    monkeypatch.setattr("backend.app.middleware.resolve_actor", resolve_actor)


class Clock:
    def __init__(self, now: float = 0.0):
        self.now = now

    def __call__(self) -> float:
        return self.now


def rate_limit_client(
    *,
    limit: int = 2,
    window_seconds: int = 10,
    clock: Clock | None = None,
    trusted_proxy_ips: frozenset[str] = frozenset(),
    max_callers: int = 10_000,
):
    app = FastAPI()

    @app.get("/api/v1/example")
    def example():
        return {"ok": True}

    @app.get("/health")
    def health():
        return {"ok": True}

    middleware = RateLimitMiddleware(
        app,
        limit=limit,
        window_seconds=window_seconds,
        trusted_proxy_ips=trusted_proxy_ips,
        max_callers=max_callers,
        clock=clock or Clock(),
    )
    return TestClient(middleware), middleware


def test_rate_limit_settings_have_validated_defaults(monkeypatch):
    for name in (
        "API_RATE_LIMIT_REQUESTS",
        "API_RATE_LIMIT_WINDOW_SECONDS",
        "TRUSTED_PROXY_IPS",
    ):
        monkeypatch.delenv(name, raising=False)
    get_settings.cache_clear()

    settings = Settings.from_environment()

    assert settings.rate_limit_requests == 120
    assert settings.rate_limit_window_seconds == 60
    assert settings.trusted_proxy_ips == frozenset()


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("API_RATE_LIMIT_REQUESTS", "0"),
        ("API_RATE_LIMIT_REQUESTS", "-1"),
        ("API_RATE_LIMIT_REQUESTS", "many"),
        ("API_RATE_LIMIT_WINDOW_SECONDS", "0"),
        ("API_RATE_LIMIT_WINDOW_SECONDS", "-1"),
        ("API_RATE_LIMIT_WINDOW_SECONDS", "soon"),
    ],
)
def test_invalid_rate_limit_settings_fail_startup(monkeypatch, name, value):
    monkeypatch.setenv(name, value)

    with pytest.raises(RuntimeError, match=name):
        Settings.from_environment()


def test_invalid_trusted_proxy_setting_fails_startup(monkeypatch):
    monkeypatch.setenv("TRUSTED_PROXY_IPS", "203.0.113.10,not-an-ip")

    with pytest.raises(RuntimeError, match="TRUSTED_PROXY_IPS"):
        Settings.from_environment()


def test_rate_limit_rejects_excess_with_retry_after_and_skips_health():
    client, _ = rate_limit_client(limit=2, window_seconds=10)

    assert client.get("/api/v1/example").status_code == 200
    assert client.get("/api/v1/example").status_code == 200
    rejected = client.get("/api/v1/example")

    assert rejected.status_code == 429
    assert rejected.json() == {"detail": "Rate limit exceeded; retry later."}
    assert rejected.headers["Retry-After"] == "10"
    assert client.get("/health").status_code == 200


def test_rate_limit_window_resets_and_retry_after_rounds_up():
    clock = Clock(100.0)
    client, _ = rate_limit_client(limit=1, window_seconds=10, clock=clock)

    assert client.get("/api/v1/example").status_code == 200
    clock.now = 100.2
    rejected = client.get("/api/v1/example")
    assert rejected.status_code == 429
    assert rejected.headers["Retry-After"] == "10"

    clock.now = 110.0
    assert client.get("/api/v1/example").status_code == 200


def test_session_credentials_have_independent_hashed_caller_keys():
    client, middleware = rate_limit_client(limit=1)

    first = client.get(
        "/api/v1/example",
        headers={"Cookie": "securehub_session=first-secret"},
    )
    repeated = client.get(
        "/api/v1/example",
        headers={"Cookie": "securehub_session=first-secret"},
    )
    other = client.get(
        "/api/v1/example",
        headers={"Cookie": "securehub_session=second-secret"},
    )

    assert (first.status_code, repeated.status_code, other.status_code) == (200, 429, 200)
    assert len(middleware._counters) == 2
    assert all(key.startswith("session:") for key in middleware._counters)
    assert all("secret" not in key for key in middleware._counters)


def test_forwarded_address_is_used_only_from_a_trusted_proxy():
    client, middleware = rate_limit_client(
        limit=1,
        trusted_proxy_ips=frozenset({"203.0.113.10"}),
    )

    scope = {
        "type": "http",
        "path": "/api/v1/example",
        "headers": [(b"x-forwarded-for", b"198.51.100.7, 203.0.113.10")],
        "client": ("203.0.113.10", 1234),
    }
    assert asyncio.run(middleware._caller_key(scope)) == "ip:198.51.100.7"

    untrusted_scope = {
        **scope,
        "client": ("192.0.2.20", 1234),
    }
    assert asyncio.run(middleware._caller_key(untrusted_scope)) == "ip:192.0.2.20"

    malformed_scope = {
        **scope,
        "headers": [(b"x-forwarded-for", b"198.51.100.7, invalid")],
    }
    assert asyncio.run(middleware._caller_key(malformed_scope)) == "ip:203.0.113.10"
    assert client.get("/api/v1/example").status_code == 200


def test_caller_counter_map_is_bounded_and_overflow_is_limited():
    client, middleware = rate_limit_client(limit=1, max_callers=2)

    for credential in ("first", "second", "third"):
        assert client.get(
            "/api/v1/example",
            headers={"Cookie": f"securehub_session={credential}"},
        ).status_code == 200

    assert len(middleware._counters) == 2
    rejected = client.get(
        "/api/v1/example",
        headers={"Cookie": "securehub_session=fourth"},
    )
    assert rejected.status_code == 429
    assert rejected.headers["Retry-After"] == "10"
