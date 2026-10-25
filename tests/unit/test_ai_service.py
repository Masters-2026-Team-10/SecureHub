import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "shared"))
sys.path.insert(0, str(ROOT / "backend" / "domains" / "ai_analysis"))

from backend.domains.ai_analysis import ai_service


def test_configured_ai_providers_reflects_provider_configuration(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "configured")
    monkeypatch.delenv("AI_BASE_URL", raising=False)
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    providers = ai_service.configured_ai_providers()

    assert providers == {"demo": True, "ollama": False, "cloudflare": False, "groq": True}


def test_provider_details_lists_only_the_environment_provider(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", "ollama")
    monkeypatch.setenv("AI_BASE_URL", "http://ollama")
    monkeypatch.setattr(ai_service, "project_ai_provider", lambda project: "ollama")
    details = ai_service.ai_provider_details("project-1")

    assert details["selected"] == "ollama"
    assert [provider["id"] for provider in details["providers"]] == ["ollama"]


def test_provider_details_also_lists_a_project_override(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", "ollama")
    monkeypatch.setattr(ai_service, "project_ai_provider", lambda project: "demo")
    details = ai_service.ai_provider_details("project-1")

    assert [provider["id"] for provider in details["providers"]] == ["ollama", "demo"]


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
    assert rules["allowHostedAi"] is False


def test_demo_analysis_is_advisory_and_cites_only_supplied_findings():
    result = ai_service.demo_analysis(
        {"findings": [{"id": "finding-1", "severity": "HIGH"}]}
    )

    assert result["risk"] == "high"
    assert result["falsePositiveAssessment"] == "uncertain"
    assert result["citations"] == ["finding-1"]


def test_usage_tokens_normalizes_provider_shapes():
    assert ai_service.usage_tokens({"input_tokens": 12, "output_tokens": 8}) == 20
    assert ai_service.usage_tokens({"total_tokens": 31, "output_tokens": 8}) == 31
    assert ai_service.usage_tokens(None) == 0


def test_internal_user_rejects_malformed_identity():
    with pytest.raises(ai_service.HTTPException) as error:
        ai_service.internal_user("not-a-uuid")

    assert error.value.status_code == 403
