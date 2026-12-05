import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "shared"))
sys.path.insert(0, str(ROOT / "backend" / "domains" / "ai_analysis"))

from backend.domains.ai_analysis import ai_service


class _ModelsResponse:
    def __init__(self, ids):
        self._ids = ids

    def raise_for_status(self):
        return None

    def json(self):
        return {"object": "list", "data": [{"id": model_id} for model_id in self._ids]}


BASE_URL = "http://ai.example.test/v1"


@pytest.fixture(autouse=True)
def _ai_settings(monkeypatch):
    """Every AI setting comes from the environment; tests override what they exercise."""
    monkeypatch.setenv("AI_MODEL", "security-model")
    monkeypatch.setenv("AI_PROBE_TIMEOUT_SECONDS", "2")


def test_ai_status_is_unavailable_when_ai_is_switched_off(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", "")
    status = ai_service.ai_status()

    assert status["configured"] is False
    assert status["available"] is False
    assert "not configured" in status["reason"]
    assert "provider" not in status


def test_ai_status_is_unavailable_when_the_endpoint_cannot_be_reached(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL)

    def unreachable(url, **kwargs):
        raise ai_service.httpx.ConnectError("refused")

    monkeypatch.setattr(ai_service.httpx, "get", unreachable)
    status = ai_service.ai_status()

    assert status["configured"] is True
    assert status["available"] is False
    assert status["reason"] == "The AI service could not be reached."
    assert "ai.example.test" not in status["reason"]


def test_ai_status_is_unavailable_when_the_model_is_missing(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL)
    monkeypatch.setenv("AI_MODEL", "security-model")
    monkeypatch.setattr(ai_service.httpx, "get", lambda url, **kwargs: _ModelsResponse(["other-model"]))
    status = ai_service.ai_status()

    assert status["available"] is False
    assert status["reason"] == "Model security-model is not available."


def test_ai_status_probes_the_openai_compatible_models_endpoint(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL + "/")
    monkeypatch.setenv("AI_MODEL", "security-model")
    monkeypatch.delenv("AI_API_KEY", raising=False)
    calls = []

    def models(url, **kwargs):
        calls.append((url, kwargs.get("headers")))
        return _ModelsResponse(["security-model"])

    monkeypatch.setattr(ai_service.httpx, "get", models)
    status = ai_service.ai_status()

    assert status["available"] is True
    assert status["reason"] == ""
    assert calls == [(BASE_URL + "/models", {})]


def test_untagged_model_matches_latest_tag(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL)
    monkeypatch.setenv("AI_MODEL", "security-model")
    monkeypatch.setattr(ai_service.httpx, "get", lambda url, **kwargs: _ModelsResponse(["security-model:latest"]))

    assert ai_service.ai_status()["available"] is True


class _CompletionResponse:
    def __init__(self, content):
        self._content = content

    def raise_for_status(self):
        return None

    def json(self):
        return {
            "choices": [{"message": {"role": "assistant", "content": self._content}}],
            "usage": {"prompt_tokens": 12, "completion_tokens": 8, "total_tokens": 20},
        }


def test_analysis_uses_chat_completions_with_a_json_schema(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL)
    monkeypatch.setenv("AI_MODEL", "security-model")
    monkeypatch.setenv("AI_API_KEY", "test-api-key")
    sent = {}

    def post(url, **kwargs):
        sent["url"] = url
        sent.update(kwargs)
        return _CompletionResponse('{"summary": "ok"}')

    monkeypatch.setattr(ai_service.httpx, "post", post)
    result, usage, model = ai_service.ai_analysis({"findings": []})

    assert result == {"summary": "ok"}
    assert usage["total_tokens"] == 20
    assert model == "security-model"
    assert sent["url"] == BASE_URL + "/chat/completions"
    assert sent["headers"] == {"Authorization": "Bearer test-api-key"}
    assert sent["json"]["response_format"]["type"] == "json_schema"
    assert sent["json"]["response_format"]["json_schema"]["schema"] == ai_service.ANALYSIS_SCHEMA


def test_chat_sends_no_authorization_header_without_a_key(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL)
    monkeypatch.delenv("AI_API_KEY", raising=False)
    sent = {}

    def post(url, **kwargs):
        sent.update(kwargs)
        return _CompletionResponse("Fix the input validation.")

    monkeypatch.setattr(ai_service.httpx, "post", post)
    answer, _, _ = ai_service.run_security_chat([{"role": "user", "content": "How do I fix it?"}], {})

    assert answer == "Fix the input validation."
    assert sent["headers"] == {}
    assert "response_format" not in sent["json"]


def test_unreachable_endpoint_during_a_call_is_503(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL)

    def refused(url, **kwargs):
        raise ai_service.httpx.ConnectError("refused")

    monkeypatch.setattr(ai_service.httpx, "post", refused)

    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.run_security_chat([{"role": "user", "content": "hi"}], {})

    assert error.value.status_code == 503


def test_require_ai_available_raises_503_when_unavailable(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", "")

    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.require_ai_available()

    assert error.value.status_code == 503
    assert error.value.detail.startswith("AI unavailable:")


def test_create_analysis_refuses_when_ai_is_unavailable(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", "")
    monkeypatch.setattr(
        ai_service,
        "analysis_items",
        lambda project, scan_id=None, finding_id=None: [{"id": "finding-1", "severity": "HIGH"}],
    )

    def no_database():
        raise AssertionError("analysis must not touch the database when AI is unavailable")

    monkeypatch.setattr(ai_service, "db", no_database)

    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.create_analysis("project-1", ("user-1",), finding_id="finding-1")

    assert error.value.status_code == 503


def test_guardrails_come_from_the_environment(monkeypatch):
    monkeypatch.setenv("AI_REDACT_PII", "false")
    monkeypatch.setenv("AI_MAX_FINDINGS", "500")
    monkeypatch.setenv("AI_MIN_CONFIDENCE", "0.75")
    monkeypatch.delenv("AI_MONTHLY_TOKEN_BUDGET", raising=False)
    rules = ai_service.guardrails_for("project-1")

    assert rules["redactPii"] is False
    assert rules["redactSecrets"] is True
    assert rules["maxFindings"] == 100
    assert rules["minConfidence"] == 0.75
    assert rules["monthlyTokenBudget"] == 100000
    assert "allowedProviders" not in rules


def test_usage_tokens_normalizes_provider_shapes():
    assert ai_service.usage_tokens({"input_tokens": 12, "output_tokens": 8}) == 20
    assert ai_service.usage_tokens({"total_tokens": 31, "output_tokens": 8}) == 31
    assert ai_service.usage_tokens(None) == 0


class _Result:
    def __init__(self, *, one=None, all_rows=()):
        self.one = one
        self.all_rows = list(all_rows)

    def fetchone(self):
        return self.one

    def fetchall(self):
        return self.all_rows


class _Connection:
    def __init__(self, results):
        self.results = iter(results)

    def execute(self, *args, **kwargs):
        return next(self.results)


class _Database:
    def __init__(self, results):
        self.connection = _Connection(results)

    def __call__(self):
        return self

    def __enter__(self):
        return self.connection

    def __exit__(self, exc_type, exc, traceback):
        return False


def _exhausted_budget(monkeypatch):
    monkeypatch.setattr(
        ai_service,
        "guardrails_for",
        lambda project: {
            "redactSecrets": False,
            "redactPii": False,
            "minConfidence": 0.6,
            "monthlyTokenBudget": 1000,
        },
    )
    monkeypatch.setattr(ai_service, "monthly_ai_usage", lambda project: 1000)
    monkeypatch.setattr(ai_service, "require_ai_available", lambda: {"available": True})
    monkeypatch.setattr(ai_service, "redact_analysis_value", lambda value, pii=True: value)
    monkeypatch.setattr(ai_service, "ai_budget_retry_after", lambda *args, **kwargs: 321)


def _unexpected_ai_call(*args, **kwargs):
    raise AssertionError("an over-budget request must not call the AI provider")


@pytest.mark.parametrize(
    ("now", "reset", "retry_after"),
    [
        (
            datetime(2026, 1, 31, 12, tzinfo=timezone.utc),
            datetime(2026, 2, 1, tzinfo=timezone.utc),
            43200,
        ),
        (
            datetime(2024, 2, 29, 23, 59, 59, 500000, tzinfo=timezone.utc),
            datetime(2024, 3, 1, tzinfo=timezone.utc),
            1,
        ),
        (
            datetime(2026, 12, 31, 23, tzinfo=timezone.utc),
            datetime(2027, 1, 1, tzinfo=timezone.utc),
            3600,
        ),
    ],
)
def test_ai_budget_retry_after_uses_the_next_calendar_month(now, reset, retry_after):
    assert ai_service.monthly_usage_reset_at(now) == reset
    assert ai_service.ai_budget_retry_after(now) == retry_after


def test_create_analysis_budget_rejection_includes_retry_after(monkeypatch):
    _exhausted_budget(monkeypatch)
    monkeypatch.setattr(
        ai_service,
        "analysis_items",
        lambda project, scan_id=None, finding_id=None: [{"id": "finding-1"}],
    )
    monkeypatch.setattr(ai_service, "ai_analysis", _unexpected_ai_call)

    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.create_analysis("project-1", ("user-1",), finding_id="finding-1")

    assert error.value.status_code == 429
    assert error.value.headers == {"Retry-After": "321"}


def test_telegram_budget_rejection_includes_retry_after(monkeypatch):
    _exhausted_budget(monkeypatch)
    monkeypatch.setattr(
        ai_service,
        "db",
        _Database([_Result(one=("user-1", "owner@example.com", "Owner"))]),
    )
    monkeypatch.setattr(ai_service, "run_security_chat", _unexpected_ai_call)
    payload = ai_service.TelegramChatIn(
        user_id=str(uuid.uuid4()),
        question="How do I fix this finding?",
    )

    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.telegram_chat("project-1", payload)

    assert error.value.status_code == 429
    assert error.value.headers == {"Retry-After": "321"}


def test_chat_budget_rejection_includes_retry_after(monkeypatch):
    _exhausted_budget(monkeypatch)
    conversation_id = str(uuid.uuid4())
    monkeypatch.setattr(
        ai_service,
        "db",
        _Database(
            [
                _Result(one=(conversation_id,)),
                _Result(all_rows=[]),
                _Result(all_rows=[]),
                _Result(one=None),
            ]
        ),
    )
    monkeypatch.setattr(ai_service, "run_security_chat", _unexpected_ai_call)
    payload = ai_service.ChatIn(
        question="How do I fix this finding?",
        conversation_id=conversation_id,
    )

    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.chat_for_user("project-1", payload, ("user-1",))

    assert error.value.status_code == 429
    assert error.value.headers == {"Retry-After": "321"}


def test_internal_user_rejects_malformed_identity():
    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.internal_user("not-a-uuid")

    assert error.value.status_code == 403


@pytest.mark.parametrize("missing", ["AI_BASE_URL", "AI_MODEL", "AI_PROBE_TIMEOUT_SECONDS"])
def test_missing_ai_setting_is_not_configured_and_never_probes(monkeypatch, missing):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL)
    monkeypatch.delenv(missing)

    def no_probe(*args, **kwargs):
        raise AssertionError("an unconfigured AI endpoint must not be probed")

    monkeypatch.setattr(ai_service.httpx, "get", no_probe)
    status = ai_service.ai_status()

    assert status["configured"] is False
    assert missing in status["reason"]
    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.require_ai_available()
    assert error.value.status_code == 503
    assert error.value.detail.startswith("AI unavailable: AI is not configured")


def test_invalid_probe_timeout_is_not_configured(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL)
    monkeypatch.setenv("AI_PROBE_TIMEOUT_SECONDS", "soon")

    assert ai_service.ai_status()["configured"] is False


def test_probe_uses_the_configured_timeout(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL)
    monkeypatch.setenv("AI_PROBE_TIMEOUT_SECONDS", "0.5")
    seen = {}

    def get(url, **kwargs):
        seen.update(kwargs)
        return _ModelsResponse(["security-model"])

    monkeypatch.setattr(ai_service.httpx, "get", get)

    assert ai_service.ai_status()["available"] is True
    assert seen["timeout"] == 0.5


def test_chat_completion_refuses_without_a_model(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", BASE_URL)
    monkeypatch.delenv("AI_MODEL")

    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.run_security_chat([{"role": "user", "content": "hi"}], {})
    assert error.value.status_code == 503
