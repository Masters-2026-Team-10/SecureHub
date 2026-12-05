import asyncio
import os
from datetime import datetime, timezone
from unittest.mock import patch

import pytest
from fastapi import HTTPException, Request
from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_URL", "postgresql://unused:unused@localhost/unused")

@pytest.fixture(autouse=True)
def _patch_resolve_actor_for_tests(monkeypatch):
    """Make rate-limit and platform tests independent of database availability."""

    def resolve_actor(credential, db, auth_provider, demo_enabled):
        return (1, f"{credential}@example.com", credential)

    monkeypatch.setattr("backend.app.middleware.resolve_actor", resolve_actor)


from backend.app.application import create_app
from backend.app.middleware import SessionIdentityMiddleware
from backend.domains.authentication.auth_service import create_csrf_token
from backend.domains.ai_analysis import ai_service
from backend.domains.ai_analysis.schemas import AISettingsIn, ChatIn
from backend.shared.securehub.config import get_settings
from backend.shared.securehub.redaction import redact
from backend.shared.securehub import routing
from backend.shared.securehub.routing import owner as route_owner
from backend.shared.securehub.scanners import scanner_registry
from backend.shared.securehub.security import password_hash, password_valid
from backend.shared.securehub.validation import next_schedule, validate_scan_target_url


def test_password_hash_round_trip():
    encoded = password_hash("long-secure-password")
    assert password_valid("long-secure-password", encoded)
    assert not password_valid("wrong-password", encoded)


def test_daily_schedule_moves_forward():
    now = datetime(2026, 9, 28, 3, 0, tzinfo=timezone.utc)
    assert next_schedule("DAILY", 2, 1, now) == datetime(2026, 9, 29, 2, 0, tzinfo=timezone.utc)


def test_weekly_schedule_uses_iso_weekday():
    now = datetime(2026, 9, 28, 1, 0, tzinfo=timezone.utc)  # Monday
    assert next_schedule("WEEKLY", 2, 1, now) == datetime(2026, 9, 28, 2, 0, tzinfo=timezone.utc)


def test_manual_schedule_has_no_next_run():
    assert next_schedule("MANUAL", 2, 1, datetime.now(timezone.utc)) is None


def test_monthly_schedule_clamps_short_month():
    now = datetime(2026, 1, 31, 23, 0, tzinfo=timezone.utc)
    assert next_schedule("MONTHLY", 2, 31, now) == datetime(2026, 2, 28, 2, 0, tzinfo=timezone.utc)


def test_secret_and_pii_redaction():
    value = {"text": "api_key=secret-value user@example.com 203.0.113.7"}
    redacted = redact(value, True)["text"]
    assert "secret-value" not in redacted
    assert "user@example.com" not in redacted
    assert "203.0.113.7" not in redacted


def test_public_scan_target_validation_blocks_private_network():
    with patch("backend.shared.securehub.validation.socket.getaddrinfo", return_value=[(None, None, None, None, ("127.0.0.1", 443))]):
        try:
            validate_scan_target_url("https://internal.example")
        except HTTPException as exc:
            assert exc.status_code == 400
        else:
            raise AssertionError("private target was accepted")


def test_public_scan_target_validation_accepts_public_https():
    with patch("backend.shared.securehub.validation.socket.getaddrinfo", return_value=[(None, None, None, None, ("93.184.216.34", 443))]):
        assert validate_scan_target_url("https://example.com/") == "https://example.com"


def test_scan_target_accepts_only_the_local_dast_fixture_in_local_mode():
    with patch.dict(os.environ, {"SECUREHUB_ENV": "local"}):
        assert validate_scan_target_url("http://vulnerable-web:3000/") == "http://vulnerable-web:3000"
        try:
            validate_scan_target_url("http://localhost:3000")
        except HTTPException as exc:
            assert exc.status_code == 400
        else:
            raise AssertionError("an arbitrary local target was accepted")


def test_scan_target_rejects_local_fixture_outside_local_mode():
    with patch.dict(os.environ, {"SECUREHUB_ENV": "production"}):
        try:
            validate_scan_target_url("http://vulnerable-web:3000")
        except HTTPException as exc:
            assert exc.status_code == 400
        else:
            raise AssertionError("the local fixture was accepted in production")


def test_scan_target_rejects_credentials_and_non_https():
    for value in ("http://example.com", "https://user:pass@example.com", "https://example.com:8443"):
        try:
            validate_scan_target_url(value)
        except HTTPException as exc:
            assert exc.status_code == 400
        else:
            raise AssertionError(f"unsafe target was accepted: {value}")


def test_redaction_can_preserve_pii_when_disabled():
    value = "owner@example.com api_key=secret"
    redacted = redact(value, False)
    assert "owner@example.com" in redacted and "secret" not in redacted


def test_analysis_schema_requires_governance_fields():
    required = set(ai_service.ANALYSIS_SCHEMA["required"])
    assert {"summary", "risk", "falsePositiveAssessment", "confidence", "remediation", "limitations", "citations"} <= required


def test_builtin_scanner_registry(monkeypatch):
    monkeypatch.delenv("SCANNER_REGISTRY_JSON", raising=False)
    scanners = scanner_registry()
    assert scanners["SAST"]["targetKind"] == "repository"
    assert scanners["DAST"]["targetKind"] == "url"


def test_custom_scanner_registry(monkeypatch):
    monkeypatch.setenv("SCANNER_REGISTRY_JSON", '[{"id":"sca","label":"SCA","targetKind":"repository","workerUrlEnv":"SCA_WORKER_URL"}]')
    assert scanner_registry()["SCA"]["workerUrlEnv"] == "SCA_WORKER_URL"


def test_usage_token_normalization():
    assert ai_service.usage_tokens({"total_tokens": 25}) == 25
    assert ai_service.usage_tokens({"prompt_tokens": 10, "completion_tokens": 8}) == 18
    assert ai_service.usage_tokens({"input_tokens": 7, "output_tokens": 4}) == 11


def test_gateway_domain_routing():
    assert routing.owner("/api/v1/auth/login") == "authentication"
    assert routing.owner("/api/v1/projects/p/scan-profiles") == "scans"
    assert routing.owner("/api/v1/projects/p/findings/f/analysis") == "ai-analysis"
    assert routing.owner("/api/v1/projects/p/notifications") == "notifications"
    assert routing.owner("/api/v1/projects/p/repositories") == "projects"


def test_gateway_uses_cookie_session_without_overriding_cli_header():
    assert routing.add_session_header({}, "cookie-token")["x-demo-user"] == "cookie-token"
    assert routing.add_session_header({"x-demo-user": "cli-token"}, "cookie-token")["x-demo-user"] == "cli-token"
    assert routing.add_session_header({"Authorization": "Bearer cognito-jwt"}, None)["x-demo-user"] == "cognito-jwt"
    assert routing.add_session_header({"Authorization": "Bearer cognito-jwt"}, "cookie-token")["x-demo-user"] == "cookie-token"


def test_gateway_extracts_session_cookie_from_headers():
    assert routing.add_session_header(
        {"Cookie": "other=value; securehub_session=cookie-token"}
    )["x-demo-user"] == "cookie-token"


def test_session_identity_middleware_uses_shared_header_extraction():
    captured_scopes = []

    async def app(scope, receive, send):
        captured_scopes.append(scope)

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        pass

    scope = {
        "type": "http",
        "path": "/api/v1/projects",
        "headers": [
            (b"cookie", b"securehub_session=cookie-token"),
            (b"authorization", b"Bearer bearer-token"),
        ],
    }
    asyncio.run(SessionIdentityMiddleware(app)(scope, receive, send))

    assert (b"x-demo-user", b"cookie-token") in captured_scopes[0]["headers"]


def test_shared_route_ownership_matches_gateway():
    paths = ["/api/v1/auth/login", "/api/v1/projects/p/scans", "/api/v1/projects/p/findings", "/api/v1/projects/p/ai-guardrails", "/api/v1/projects/p/ai/conversations", "/api/v1/projects/p/telegram"]
    assert [route_owner(path) for path in paths] == [routing.owner(path) for path in paths]


def test_chat_input_supports_persisted_conversation_context():
    payload = ChatIn(question="How should this finding be remediated?", finding_id="finding-1", conversation_id="conversation-1")
    assert payload.finding_id == "finding-1"
    assert payload.conversation_id == "conversation-1"


def test_login_response_omits_token_for_browser_requests():
    """Browser login must never expose the raw session token in the response body."""
    from unittest.mock import patch
    from backend.domains.authentication import routes as auth_routes

    fake_token = "super-secret-session-token"
    fake_expires = "2026-12-01T00:00:00Z"
    fake_row = ("user-1", "owner@demo.local", "Owner")

    with patch.object(auth_routes, "authenticate_user", return_value=(fake_token, fake_expires, fake_row)), \
         patch.object(auth_routes, "session_cookie_options", return_value=(False, 3600)):
        from fastapi.testclient import TestClient
        from fastapi import FastAPI

        app = FastAPI()
        auth_routes.register_routes(app)
        client = TestClient(app, raise_server_exceptions=True)

        # Browser request: has Origin header, no X-SecureHub-CLI
        response = client.post(
            "/api/v1/auth/login",
            json={"email": "owner@demo.local", "password": "password123"},
            headers={"Origin": "http://localhost:8080"},
        )
        assert response.status_code == 200
        body = response.json()
        assert "token" not in body
        assert "expiresAt" in body
        assert body["user"]["email"] == "owner@demo.local"


def test_login_response_includes_token_for_cli_requests():
    """CLI login (X-SecureHub-CLI: 1 with no Origin) must receive the raw token."""
    from unittest.mock import patch
    from backend.domains.authentication import routes as auth_routes

    fake_token = "super-secret-session-token"
    fake_expires = "2026-12-01T00:00:00Z"
    fake_row = ("user-1", "owner@demo.local", "Owner")

    with patch.object(auth_routes, "authenticate_user", return_value=(fake_token, fake_expires, fake_row)), \
         patch.object(auth_routes, "session_cookie_options", return_value=(False, 3600)):
        from fastapi.testclient import TestClient
        from fastapi import FastAPI

        app = FastAPI()
        auth_routes.register_routes(app)
        client = TestClient(app, raise_server_exceptions=True)

        # CLI request: X-SecureHub-CLI: 1, no Origin
        response = client.post(
            "/api/v1/auth/login",
            json={"email": "owner@demo.local", "password": "password123"},
            headers={"X-SecureHub-CLI": "1"},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["token"] == fake_token
        assert body["user"]["email"] == "owner@demo.local"


def test_session_identity_middleware_mutates_scope_in_place():
    """The middleware must mutate scope["headers"] in-place, not create a new scope dict."""
    import asyncio
    from backend.app.middleware import SessionIdentityMiddleware

    original_scope = {
        "type": "http",
        "path": "/api/v1/projects",
        "headers": [
            (b"cookie", b"securehub_session=my-token"),
        ],
    }
    scope_id_before = id(original_scope)

    async def app(scope, receive, send):
        pass

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        pass

    asyncio.run(SessionIdentityMiddleware(app)(original_scope, receive, send))

    # The same dict object must have been mutated
    assert id(original_scope) == scope_id_before
    assert (b"x-demo-user", b"my-token") in original_scope["headers"]


@pytest.fixture
def composed_app_factory(monkeypatch):
    def build(limit: int = 120):
        monkeypatch.setenv("SERVICE_NAME", "platform")
        monkeypatch.setenv("PUBLIC_URL", "http://localhost:8080")
        monkeypatch.setenv("API_RATE_LIMIT_REQUESTS", str(limit))
        monkeypatch.setenv("API_RATE_LIMIT_WINDOW_SECONDS", "60")
        monkeypatch.setenv("TRUSTED_PROXY_IPS", "")
        get_settings.cache_clear()
        app = create_app()
        actions = []

        @app.post("/api/v1/test-boundary")
        def boundary(request: Request):
            actions.append(request.headers.get("x-demo-user"))
            return {
                "credential": request.headers.get("x-demo-user"),
                "csrfProof": request.headers.get("x-csrf-token"),
            }

        app.state.boundary_actions = actions
        return app, TestClient(app)

    yield build
    get_settings.cache_clear()


def test_composed_platform_middleware_order(composed_app_factory):
    app, _ = composed_app_factory()

    assert [middleware.cls.__name__ for middleware in app.user_middleware] == [
        "CorrelationIdMiddleware",
        "CORSMiddleware",
        "RateLimitMiddleware",
        "CsrfProtectionMiddleware",
        "SessionIdentityMiddleware",
    ]


def test_composed_platform_wraps_rate_limit_errors_with_cors_and_correlation(
    composed_app_factory,
):
    _, client = composed_app_factory(limit=1)
    origin = "http://localhost:8080"
    preflight = client.options(
        "/api/v1/test-boundary",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-csrf-token",
        },
    )

    assert preflight.status_code == 200
    assert preflight.headers["Access-Control-Allow-Origin"] == origin
    assert "x-csrf-token" in preflight.headers["Access-Control-Allow-Headers"].lower()

    headers = {
        "Origin": origin,
        "Authorization": "Bearer bearer-token",
        "X-Correlation-ID": "boundary-trace",
    }
    accepted = client.post("/api/v1/test-boundary", headers=headers)
    rejected = client.post("/api/v1/test-boundary", headers=headers)

    assert accepted.status_code == 200
    assert accepted.json()["credential"] == "bearer-token"
    assert accepted.headers["Access-Control-Allow-Origin"] == origin
    assert accepted.headers["x-correlation-id"] == "boundary-trace"
    assert rejected.status_code == 429
    assert rejected.headers["Retry-After"] == "60"
    assert rejected.headers["Access-Control-Allow-Origin"] == origin
    assert rejected.headers["x-correlation-id"] == "boundary-trace"


def test_composed_platform_enforces_csrf_and_preserves_bearer_requests(
    composed_app_factory,
):
    app, client = composed_app_factory()
    origin = "http://localhost:8080"
    cookie_headers = {
        "Origin": origin,
        "Cookie": "securehub_session=cookie-token",
    }

    missing = client.post("/api/v1/test-boundary", headers=cookie_headers)
    invalid = client.post(
        "/api/v1/test-boundary",
        headers={**cookie_headers, "X-CSRF-Token": "invalid"},
    )
    valid = client.post(
        "/api/v1/test-boundary",
        headers={
            **cookie_headers,
            "X-CSRF-Token": create_csrf_token("cookie-token"),
        },
    )
    bearer = client.post(
        "/api/v1/test-boundary",
        headers={"Origin": origin, "Authorization": "Bearer bearer-token"},
    )

    assert missing.status_code == 403
    assert invalid.status_code == 403
    assert valid.status_code == 200
    assert valid.json() == {
        "credential": "cookie-token",
        "csrfProof": create_csrf_token("cookie-token"),
    }
    assert bearer.status_code == 200
    assert bearer.json()["credential"] == "bearer-token"
    assert app.state.boundary_actions == ["cookie-token", "bearer-token"]
