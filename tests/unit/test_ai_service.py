import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "shared"))
sys.path.insert(0, str(ROOT / "backend" / "services" / "ai-analysis"))

import ai_service


def test_configured_ai_providers_applies_administrator_allowlist(monkeypatch):
    monkeypatch.setenv("AI_PROVIDERS_ALLOWED", "demo,groq")
    monkeypatch.setenv("GROQ_API_KEY", "configured")
    monkeypatch.delenv("OLLAMA_BASE_URL", raising=False)
    providers = ai_service.configured_ai_providers()

    assert providers == {"demo": True, "ollama": False, "cloudflare": False, "groq": True}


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
