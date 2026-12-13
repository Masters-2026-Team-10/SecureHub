"""Langfuse tracing is opt-in and must never break the AI request path."""

from __future__ import annotations

import pytest

from backend.domains.ai_analysis import ai_service
from backend.shared.securehub import langfuse_tracing


@pytest.fixture(autouse=True)
def _clean_langfuse(monkeypatch):
    """Keep each test isolated from the ambient environment and client cache."""

    for name in ("LANGFUSE_PUBLIC_KEY", "LANGFUSE_SECRET_KEY", "LANGFUSE_BASE_URL", "LANGFUSE_TRACING_ENABLED"):
        monkeypatch.delenv(name, raising=False)
    langfuse_tracing.reset()
    yield
    langfuse_tracing.reset()


class _FakeObservation:
    def __init__(self) -> None:
        self.updates: list[dict] = []

    def update(self, **kwargs):
        self.updates.append(kwargs)
        return self


class _FakeContext:
    def __init__(self, obs: _FakeObservation) -> None:
        self._obs = obs

    def __enter__(self) -> _FakeObservation:
        return self._obs

    def __exit__(self, *exc) -> bool:
        return False


class _FakeClient:
    def __init__(self) -> None:
        self.calls: list[dict] = []
        self.obs = _FakeObservation()

    def start_as_current_observation(self, **kwargs) -> _FakeContext:
        self.calls.append(kwargs)
        return _FakeContext(self.obs)


def _enable_fake_client(monkeypatch) -> _FakeClient:
    client = _FakeClient()
    monkeypatch.setattr(langfuse_tracing, "_client", client)
    monkeypatch.setattr(langfuse_tracing, "_configured", True)
    return client


def test_disabled_without_credentials():
    assert langfuse_tracing.is_enabled() is False
    assert langfuse_tracing._get_client() is None


def test_disabled_observation_is_a_no_op():
    with langfuse_tracing.span("step", input={"a": 1}) as obs:
        obs.update(output={"b": 2}, metadata={"m": 1})
    with langfuse_tracing.generation("llm", model="m", input=[{"role": "user", "content": "hi"}]) as obs:
        obs.update(output="ok", usage_details={"input": 1, "output": 2, "total": 3})
    with langfuse_tracing.attributes(user_id="u", session_id="s", tags=["t"]):
        pass


def test_configure_langfuse_is_safe_when_disabled():
    langfuse_tracing.configure_langfuse()
    assert langfuse_tracing.is_enabled() is False


def test_enabled_requires_all_three_credentials(monkeypatch):
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "pk-lf-x")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "sk-lf-x")
    assert langfuse_tracing.is_enabled() is False
    monkeypatch.setenv("LANGFUSE_BASE_URL", "https://cloud.langfuse.com")
    assert langfuse_tracing.is_enabled() is True


def test_kill_switch_disables_even_with_credentials(monkeypatch):
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "pk-lf-x")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "sk-lf-x")
    monkeypatch.setenv("LANGFUSE_BASE_URL", "https://cloud.langfuse.com")
    monkeypatch.setenv("LANGFUSE_TRACING_ENABLED", "false")
    assert langfuse_tracing.is_enabled() is False


def test_generation_records_model_input_output_and_usage(monkeypatch):
    client = _enable_fake_client(monkeypatch)

    with langfuse_tracing.generation(
        "chat-completion", model="gpt-test", input=[{"role": "user", "content": "hi"}]
    ) as obs:
        obs.update(output="hello", usage_details={"input": 3, "output": 2, "total": 5})

    assert client.calls[0]["as_type"] == "generation"
    assert client.calls[0]["name"] == "chat-completion"
    assert client.calls[0]["model"] == "gpt-test"
    assert client.obs.updates[0]["output"] == "hello"
    assert client.obs.updates[0]["usage_details"] == {"input": 3, "output": 2, "total": 5}


def test_span_records_input_and_output(monkeypatch):
    client = _enable_fake_client(monkeypatch)

    with langfuse_tracing.span("project-chat", input={"question": "q"}) as obs:
        obs.update(output={"answer": "a"})

    assert client.calls[0]["as_type"] == "span"
    assert client.calls[0]["input"] == {"question": "q"}
    assert client.obs.updates[0]["output"] == {"answer": "a"}


def test_usage_details_normalizes_provider_shapes():
    assert ai_service._usage_details({"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}) == {
        "input": 10,
        "output": 5,
        "total": 15,
    }
    assert ai_service._usage_details({"input_tokens": 4, "output_tokens": 6}) == {"input": 4, "output": 6, "total": 10}
    assert ai_service._usage_details(None) == {"input": 0, "output": 0, "total": 0}


class _CompletionResponse:
    def raise_for_status(self) -> None:
        return None

    def json(self) -> dict:
        return {
            "choices": [{"message": {"content": "the answer"}}],
            "usage": {"prompt_tokens": 3, "completion_tokens": 2, "total_tokens": 5},
        }


def test_chat_completion_records_a_generation_and_returns_the_tuple(monkeypatch):
    client = _enable_fake_client(monkeypatch)
    monkeypatch.setenv("AI_BASE_URL", "https://ai.test")
    monkeypatch.setenv("AI_MODEL", "gpt-test")
    monkeypatch.setattr(ai_service.httpx, "post", lambda *a, **kw: _CompletionResponse())

    content, usage, model = ai_service._chat_completion([{"role": "user", "content": "what is this?"}])

    assert (content, model) == ("the answer", "gpt-test")
    assert usage["total_tokens"] == 5
    assert client.calls[0]["as_type"] == "generation"
    assert client.calls[0]["model"] == "gpt-test"
    assert client.obs.updates[0]["usage_details"] == {"input": 3, "output": 2, "total": 5}
    assert client.obs.updates[0]["output"] == "the answer"


def test_traced_generation_input_and_output_are_redacted(monkeypatch):
    client = _enable_fake_client(monkeypatch)
    monkeypatch.setenv("AI_BASE_URL", "https://ai.test")
    monkeypatch.setenv("AI_MODEL", "gpt-test")
    monkeypatch.setattr(ai_service.httpx, "post", lambda *a, **kw: _CompletionResponse())

    secret = "token=supersecret123456"
    ai_service._chat_completion([{"role": "user", "content": f"leak {secret} from user@example.com"}])

    recorded = str(client.calls[0]["input"]) + str(client.obs.updates[0]["output"])
    assert "supersecret123456" not in recorded
    assert "user@example.com" not in recorded
    assert "[REDACTED]" in recorded