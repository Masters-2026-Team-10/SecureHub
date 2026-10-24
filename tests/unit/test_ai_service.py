import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "shared"))
sys.path.insert(0, str(ROOT / "backend" / "services" / "ai-analysis"))

import ai_service


class _TagsResponse:
    def __init__(self, names):
        self._names = names

    def raise_for_status(self):
        return None

    def json(self):
        return {"models": [{"name": name} for name in self._names]}


def test_ai_status_is_unavailable_when_ollama_is_not_configured(monkeypatch):
    monkeypatch.delenv("AI_BASE_URL", raising=False)
    status = ai_service.ai_status()

    assert status["provider"] == "ollama"
    assert status["configured"] is False
    assert status["available"] is False
    assert "not configured" in status["reason"]


def test_ai_status_is_unavailable_when_ollama_cannot_be_reached(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", "http://ollama:11434")

    def unreachable(url, **kwargs):
        raise ai_service.httpx.ConnectError("refused")

    monkeypatch.setattr(ai_service.httpx, "get", unreachable)
    status = ai_service.ai_status()

    assert status["configured"] is True
    assert status["available"] is False
    assert status["reason"] == "Ollama could not be reached."
    assert "ollama:11434" not in status["reason"]


def test_ai_status_is_unavailable_when_the_model_is_missing(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", "http://ollama:11434")
    monkeypatch.setenv("AI_MODEL", "qwen2.5-coder:7b")
    monkeypatch.setattr(ai_service.httpx, "get", lambda url, **kwargs: _TagsResponse(["llama3:latest"]))
    status = ai_service.ai_status()

    assert status["available"] is False
    assert "qwen2.5-coder:7b" in status["reason"]


def test_ai_status_is_available_when_the_model_is_installed(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", "http://ollama:11434/")
    monkeypatch.setenv("AI_MODEL", "qwen2.5-coder:7b")
    calls = []

    def tags(url, **kwargs):
        calls.append(url)
        return _TagsResponse(["qwen2.5-coder:7b"])

    monkeypatch.setattr(ai_service.httpx, "get", tags)
    status = ai_service.ai_status()

    assert status["available"] is True
    assert status["reason"] == ""
    assert calls == ["http://ollama:11434/api/tags"]


def test_untagged_model_matches_latest(monkeypatch):
    monkeypatch.setenv("AI_BASE_URL", "http://ollama:11434")
    monkeypatch.setenv("AI_MODEL", "llama3")
    monkeypatch.setattr(ai_service.httpx, "get", lambda url, **kwargs: _TagsResponse(["llama3:latest"]))

    assert ai_service.ai_status()["available"] is True


def test_require_ai_available_raises_503_when_unavailable(monkeypatch):
    monkeypatch.delenv("AI_BASE_URL", raising=False)

    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.require_ai_available()

    assert error.value.status_code == 503
    assert error.value.detail.startswith("AI unavailable:")


def test_create_analysis_refuses_when_ai_is_unavailable(monkeypatch):
    monkeypatch.delenv("AI_BASE_URL", raising=False)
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
    assert rules["allowedProviders"] == ["ollama"]


def test_usage_tokens_normalizes_provider_shapes():
    assert ai_service.usage_tokens({"input_tokens": 12, "output_tokens": 8}) == 20
    assert ai_service.usage_tokens({"total_tokens": 31, "output_tokens": 8}) == 31
    assert ai_service.usage_tokens(None) == 0


def test_internal_user_rejects_malformed_identity():
    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.internal_user("not-a-uuid")

    assert error.value.status_code == 403
