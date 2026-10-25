import httpx
import pytest

from backend.shared.securehub import ai_client
from backend.domains.ai_analysis.schemas import AISettingsIn


def test_ai_settings_forwards_internal_token_and_user_identity(monkeypatch):
    monkeypatch.setenv("INTERNAL_TOKEN", "internal-secret")
    monkeypatch.setenv("AI_SERVICE_URL", "http://ai-analysis:8000")
    calls = []

    def request(method, url, **kwargs):
        calls.append((method, url, kwargs))
        return httpx.Response(200, json={"selected": "demo"}, request=httpx.Request(method, url))

    monkeypatch.setattr(ai_client.httpx, "request", request)

    result = ai_client.ai_settings(
        "project-1",
        user_id="user-1",
        payload=AISettingsIn(provider="demo"),
        write=True,
    )

    assert result == {"selected": "demo"}
    assert calls[0][0:2] == ("PUT", "http://ai-analysis:8000/api/internal/ai/compat/projects/project-1/ai-settings")
    assert calls[0][2]["headers"] == {
        "Authorization": "Bearer internal-secret",
        "X-Internal-User-Id": "user-1",
    }
    assert calls[0][2]["json"] == {"provider": "demo"}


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
