import httpx
import pytest

from securehub import ai_client


def test_provider_details_forwards_internal_token(monkeypatch):
    monkeypatch.setenv("INTERNAL_TOKEN", "internal-secret")
    monkeypatch.setenv("AI_SERVICE_URL", "http://ai-analysis:8000")
    calls = []

    def request(method, url, **kwargs):
        calls.append((method, url, kwargs))
        return httpx.Response(200, json={"provider": "ollama", "available": True}, request=httpx.Request(method, url))

    monkeypatch.setattr(ai_client.httpx, "request", request)

    result = ai_client.provider_details("project-1")

    assert result == {"provider": "ollama", "available": True}
    assert calls[0][0:2] == ("GET", "http://ai-analysis:8000/api/internal/ai/projects/project-1/provider")
    assert calls[0][2]["headers"] == {"Authorization": "Bearer internal-secret"}


def test_ai_client_translates_service_http_errors(monkeypatch):
    monkeypatch.setenv("INTERNAL_TOKEN", "internal-secret")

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
