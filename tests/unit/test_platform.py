import asyncio
import os
from datetime import datetime, timezone
from unittest.mock import patch

from fastapi import HTTPException

os.environ.setdefault("DATABASE_URL", "postgresql://unused:unused@localhost/unused")
from backend.app.middleware import SessionIdentityMiddleware
from backend.domains.ai_analysis import ai_service
from backend.domains.ai_analysis.schemas import AISettingsIn, ChatIn
from backend.shared.securehub.redaction import redact
from backend.shared.securehub import routing
from backend.shared.securehub.routing import owner as route_owner
from backend.shared.securehub.scanners import scanner_registry
from backend.shared.securehub.security import password_hash, password_valid
from backend.shared.securehub.validation import next_schedule, validate_scan_target_url

def test_password_hash_round_trip():
    encoded=password_hash("long-secure-password")
    assert password_valid("long-secure-password",encoded)
    assert not password_valid("wrong-password",encoded)

def test_daily_schedule_moves_forward():
    now=datetime(2026,9,28,3,0,tzinfo=timezone.utc)
    assert next_schedule("DAILY",2,1,now)==datetime(2026,9,29,2,0,tzinfo=timezone.utc)

def test_weekly_schedule_uses_iso_weekday():
    now=datetime(2026,9,28,1,0,tzinfo=timezone.utc) # Monday
    assert next_schedule("WEEKLY",2,1,now)==datetime(2026,9,28,2,0,tzinfo=timezone.utc)

def test_manual_schedule_has_no_next_run():
    assert next_schedule("MANUAL",2,1,datetime.now(timezone.utc)) is None

def test_monthly_schedule_clamps_short_month():
    now=datetime(2026,1,31,23,0,tzinfo=timezone.utc)
    assert next_schedule("MONTHLY",2,31,now)==datetime(2026,2,28,2,0,tzinfo=timezone.utc)

def test_secret_and_pii_redaction():
    value={"text":"api_key=secret-value user@example.com 203.0.113.7"}
    redacted=redact(value,True)["text"]
    assert "secret-value" not in redacted
    assert "user@example.com" not in redacted
    assert "203.0.113.7" not in redacted

def test_public_scan_target_validation_blocks_private_network():
    with patch("backend.shared.securehub.validation.socket.getaddrinfo",return_value=[(None,None,None,None,("127.0.0.1",443))]):
        try: validate_scan_target_url("https://internal.example")
        except HTTPException as exc: assert exc.status_code==400
        else: raise AssertionError("private target was accepted")

def test_public_scan_target_validation_accepts_public_https():
    with patch("backend.shared.securehub.validation.socket.getaddrinfo",return_value=[(None,None,None,None,("93.184.216.34",443))]):
        assert validate_scan_target_url("https://example.com/")=="https://example.com"

def test_scan_target_accepts_only_the_local_dast_fixture_in_local_mode():
    with patch.dict(os.environ,{"SECUREHUB_ENV":"local"}):
        assert validate_scan_target_url("http://vulnerable-web:3000/")=="http://vulnerable-web:3000"
        try: validate_scan_target_url("http://localhost:3000")
        except HTTPException as exc: assert exc.status_code==400
        else: raise AssertionError("an arbitrary local target was accepted")

def test_scan_target_rejects_local_fixture_outside_local_mode():
    with patch.dict(os.environ,{"SECUREHUB_ENV":"production"}):
        try: validate_scan_target_url("http://vulnerable-web:3000")
        except HTTPException as exc: assert exc.status_code==400
        else: raise AssertionError("the local fixture was accepted in production")

def test_scan_target_rejects_credentials_and_non_https():
    for value in ("http://example.com","https://user:pass@example.com","https://example.com:8443"):
        try: validate_scan_target_url(value)
        except HTTPException as exc: assert exc.status_code==400
        else: raise AssertionError(f"unsafe target was accepted: {value}")

def test_redaction_can_preserve_pii_when_disabled():
    value="owner@example.com api_key=secret"
    redacted=redact(value,False)
    assert "owner@example.com" in redacted and "secret" not in redacted

def test_ai_settings_and_guardrail_input_validation():
    assert AISettingsIn(provider="groq").provider=="groq"
    try: AISettingsIn(provider="unknown")
    except Exception: pass
    else: raise AssertionError("unsupported provider accepted")

def test_analysis_schema_requires_governance_fields():
    required=set(ai_service.ANALYSIS_SCHEMA["required"])
    assert {"summary","risk","falsePositiveAssessment","confidence","remediation","limitations","citations"} <= required

def test_configured_provider_requires_credentials():
    with patch.dict(os.environ,{"AI_BASE_URL":"http://ollama","GROQ_API_KEY":"","CLOUDFLARE_ACCOUNT_ID":"","CLOUDFLARE_API_TOKEN":""},clear=False):
        providers=ai_service.configured_ai_providers()
        assert providers["ollama"] and providers["demo"]
        assert not providers["groq"] and not providers["cloudflare"]

def test_builtin_scanner_registry(monkeypatch):
    monkeypatch.delenv("SCANNER_REGISTRY_JSON",raising=False)
    scanners=scanner_registry()
    assert scanners["SAST"]["targetKind"]=="repository"
    assert scanners["DAST"]["targetKind"]=="url"

def test_custom_scanner_registry(monkeypatch):
    monkeypatch.setenv("SCANNER_REGISTRY_JSON",'[{"id":"sca","label":"SCA","targetKind":"repository","workerUrlEnv":"SCA_WORKER_URL"}]')
    assert scanner_registry()["SCA"]["workerUrlEnv"]=="SCA_WORKER_URL"

def test_usage_token_normalization():
    assert ai_service.usage_tokens({"total_tokens":25})==25
    assert ai_service.usage_tokens({"prompt_tokens":10,"completion_tokens":8})==18
    assert ai_service.usage_tokens({"input_tokens":7,"output_tokens":4})==11

def test_gateway_domain_routing():
    assert routing.owner("/api/v1/auth/login")=="authentication"
    assert routing.owner("/api/v1/projects/p/scan-profiles")=="scans"
    assert routing.owner("/api/v1/projects/p/findings/f/analysis")=="ai-analysis"
    assert routing.owner("/api/v1/projects/p/notifications")=="notifications"
    assert routing.owner("/api/v1/projects/p/repositories")=="projects"

def test_gateway_uses_cookie_session_without_overriding_cli_header():
    assert routing.add_session_header({},"cookie-token")["x-demo-user"]=="cookie-token"
    assert routing.add_session_header({"x-demo-user":"cli-token"},"cookie-token")["x-demo-user"]=="cli-token"
    assert routing.add_session_header({"Authorization":"Bearer cognito-jwt"},None)["x-demo-user"]=="cognito-jwt"
    assert routing.add_session_header({"Authorization":"Bearer cognito-jwt"},"cookie-token")["x-demo-user"]=="cookie-token"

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
    paths=["/api/v1/auth/login","/api/v1/projects/p/scans","/api/v1/projects/p/findings","/api/v1/projects/p/ai-guardrails","/api/v1/projects/p/ai/conversations","/api/v1/projects/p/telegram"]
    assert [route_owner(path) for path in paths]==[routing.owner(path) for path in paths]

def test_chat_input_supports_persisted_conversation_context():
    payload=ChatIn(question="How should this finding be remediated?",finding_id="finding-1",conversation_id="conversation-1")
    assert payload.finding_id=="finding-1"
    assert payload.conversation_id=="conversation-1"
