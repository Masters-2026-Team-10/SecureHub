import httpx
import pytest

from backend.shared.securehub import ai_client
from backend.domains.ai_analysis.schemas import AISettingsIn


def test_provider_details_forwards_internal_token(monkeypatch):
    monkeypatch.setenv("INTERNAL_TOKEN", "test-internal-token")
    monkeypatch.setenv("AI_SERVICE_URL", "http://ai-analysis:8000")
    calls = []

    def request(method, url, **kwargs):
        calls.append((method, url, kwargs))
        return httpx.Response(200, json={"model": "test-model", "available": True}, request=httpx.Request(method, url))

    monkeypatch.setattr(ai_client.httpx, "request", request)

    result = ai_client.provider_details("project-1")

    assert result == {"model": "test-model", "available": True}
    assert calls[0][0:2] == ("GET", "http://ai-analysis:8000/api/internal/ai/projects/project-1/provider")
    assert calls[0][2]["headers"] == {"Authorization": "Bearer test-internal-token"}


def test_ai_client_translates_service_http_errors(monkeypatch):
    monkeypatch.setenv("INTERNAL_TOKEN", "test-internal-token")

    def request(method, url, **kwargs):
        request = httpx.Request(method, url)
        response = httpx.Response(403, json={"detail": "membership denied"}, request=request)
        response.raise_for_status()
        return response

    monkeypatch.setattr(ai_client.httpx, "request", request)

    with pytest.raises(ai_client.HTTPException) as error:
        ai_client.provider_details("project-1")

    assert error.value.status_code == 403
    assert error.value.detail == "membership denied"
