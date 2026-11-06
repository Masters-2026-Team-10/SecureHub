import sys
import uuid
from collections import namedtuple
from datetime import datetime, timezone
import uuid
from collections import namedtuple
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "shared"))
sys.path.insert(0, str(ROOT / "backend" / "domains" / "ai_analysis"))

from backend.domains.ai_analysis import ai_service
from backend.domains.ai_analysis.schemas import ChatIn


class _FakeCursor:
    def __init__(self, row=None, rows=None):
        self.row = row
        self.rows = rows if rows is not None else []
        self.statements = []

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class _FakeConnection:
    def __init__(self, *cursors):
        self.cursors = list(cursors)
        self.cursor = self.cursors[0] if self.cursors else _FakeCursor()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, query, params=()):
        cursor = self.cursors[0] if self.cursors else self.cursor
        if len(self.cursors) > 1:
            self.cursors.pop(0)
        self.cursor = cursor
        return cursor.execute(query, params)


def _row(**fields):
    """Build a psycopg-style named row whose fields mirror the SQL column aliases."""
    return namedtuple("Row", fields)(*fields.values())


class _FakeCursor:
    def __init__(self, row=None, rows=None):
        self.row = row
        self.rows = rows if rows is not None else []
        self.statements = []

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class _FakeConnection:
    def __init__(self, *cursors):
        self.cursors = list(cursors)
        self.cursor = self.cursors[0] if self.cursors else _FakeCursor()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, query, params=()):
        cursor = self.cursors[0] if self.cursors else self.cursor
        if len(self.cursors) > 1:
            self.cursors.pop(0)
        self.cursor = cursor
        return cursor.execute(query, params)


def _row(**fields):
    """Build a psycopg-style named row whose fields mirror the SQL column aliases."""
    return namedtuple("Row", fields)(*fields.values())


class _FakeCursor:
    def __init__(self, row=None, rows=None):
        self.row = row
        self.rows = rows if rows is not None else []
        self.statements = []

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class _FakeConnection:
    def __init__(self, *cursors):
        self.cursors = list(cursors)
        self.cursor = self.cursors[0] if self.cursors else _FakeCursor()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, query, params=()):
        cursor = self.cursors[0] if self.cursors else self.cursor
        if len(self.cursors) > 1:
            self.cursors.pop(0)
        self.cursor = cursor
        return cursor.execute(query, params)


def _row(**fields):
    """Build a psycopg-style named row whose fields mirror the SQL column aliases."""
    return namedtuple("Row", fields)(*fields.values())


class _FakeCursor:
    def __init__(self, row=None, rows=None):
        self.row = row
        self.rows = rows if rows is not None else []
        self.statements = []

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class _FakeConnection:
    def __init__(self, *cursors):
        self.cursors = list(cursors)
        self.cursor = self.cursors[0] if self.cursors else _FakeCursor()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, query, params=()):
        cursor = self.cursors[0] if self.cursors else self.cursor
        if len(self.cursors) > 1:
            self.cursors.pop(0)
        self.cursor = cursor
        return cursor.execute(query, params)


def _row(**fields):
    """Build a psycopg-style named row whose fields mirror the SQL column aliases."""
    return namedtuple("Row", fields)(*fields.values())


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


def test_analysis_items_projects_every_column_by_name():
    finding_id = uuid.uuid4()
    scan_id = uuid.uuid4()
    row = _row(
        id=finding_id,
        scan_id=scan_id,
        scanner="semgrep",
        rule_id="python.lang.security.sqli",
        title="SQL injection",
        severity="HIGH",
        location="app.py:4",
        evidence="cursor.execute(query)",
    )
    connection = _FakeConnection(_FakeCursor(rows=[row]))
    with patch.object(ai_service, "db", return_value=connection):
        items = ai_service.analysis_items("project-1")

    assert items == [
        {
            "id": str(finding_id),
            "scanId": str(scan_id),
            "scanner": "semgrep",
            "ruleId": "python.lang.security.sqli",
            "title": "SQL injection",
            "severity": "HIGH",
            "location": "app.py:4",
            "evidence": "cursor.execute(query)",
        }
    ]


def test_existing_analysis_projects_every_column_by_name():
    analysis_id = uuid.uuid4()
    created = datetime(2026, 11, 1, tzinfo=timezone.utc)
    row = _row(
        id=analysis_id,
        scan_id=None,
        finding_id="finding-1",
        provider="configured",
        model="security-model",
        status="COMPLETED",
        result={"summary": "ok"},
        usage={"total_tokens": 20},
        error=None,
        created_at=created,
    )
    connection = _FakeConnection(_FakeCursor(row=row))
    with patch.object(ai_service, "db", return_value=connection):
        result = ai_service.existing_analysis("project-1", finding_id="finding-1")

    assert result == {
        "id": analysis_id,
        "scanId": None,
        "findingId": "finding-1",
        "provider": "configured",
        "model": "security-model",
        "status": "COMPLETED",
        "result": {"summary": "ok"},
        "usage": {"total_tokens": 20},
        "error": None,
        "createdAt": created,
        "reused": True,
    }


def test_analyses_for_user_projects_every_column_by_name():
    row = _row(
        id="a1",
        scan_id="s1",
        finding_id="f1",
        provider="configured",
        model="security-model",
        status="COMPLETED",
        result={"summary": "ok"},
        usage={"total_tokens": 20},
        error=None,
        created_at="2026-11-01",
    )
    connection = _FakeConnection(_FakeCursor(rows=[row]))
    with patch.object(ai_service, "db", return_value=connection):
        result = ai_service.analyses_for_user("project-1", None, None)

    assert result == [
        {
            "id": "a1",
            "scanId": "s1",
            "findingId": "f1",
            "provider": "configured",
            "model": "security-model",
            "status": "COMPLETED",
            "result": {"summary": "ok"},
            "usage": {"total_tokens": 20},
            "error": None,
            "createdAt": "2026-11-01",
        }
    ]


def test_conversations_and_messages_project_columns_by_name():
    user = _row(id="user-1", email="owner@demo.local", display_name="Owner")
    conversations = _FakeConnection(
        _FakeCursor(rows=[_row(id="c1", title="Hi", created_at="2026-11-01", updated_at="2026-11-02")])
    )
    with patch.object(ai_service, "db", return_value=conversations):
        result = ai_service.conversations_for_user("project-1", user)
    assert result == [{"id": "c1", "title": "Hi", "createdAt": "2026-11-01", "updatedAt": "2026-11-02"}]

    messages = _FakeConnection(
        _FakeCursor(row=_row(one=1)),
        _FakeCursor(
            rows=[
                _row(
                    id="m1",
                    role="assistant",
                    content="answer",
                    provider="configured",
                    model="security-model",
                    citations=[],
                    usage={"total_tokens": 5},
                    created_at="2026-11-02",
                )
            ]
        ),
    )
    with patch.object(ai_service, "db", return_value=messages):
        result = ai_service.conversation_messages_for_user("project-1", "c1", user)
    assert result == [
        {
            "id": "m1",
            "role": "assistant",
            "content": "answer",
            "provider": "configured",
            "model": "security-model",
            "citations": [],
            "usage": {"total_tokens": 5},
            "createdAt": "2026-11-02",
        }
    ]


def test_monthly_ai_usage_sums_named_usage_columns():
    primary = _FakeCursor(rows=[_row(usage={"total_tokens": 20}), _row(usage={"total_tokens": 30})])
    chat = _FakeCursor(rows=[_row(usage={"input_tokens": 5, "output_tokens": 5})])
    connection = _FakeConnection(primary, chat)
    with patch.object(ai_service, "db", return_value=connection):
        assert ai_service.monthly_ai_usage("project-1") == 60


class _RecordingConnection:
    """Record every statement; reads find nothing so chat starts a new conversation."""

    def __init__(self):
        self.statements = []

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return None

    def fetchall(self):
        return []


def test_chat_is_read_only_for_project_state(monkeypatch):
    # Chat is open to every project role, so it may only record the asker's own
    # conversation; it never writes analyses, findings, scans or configuration.
    connection = _RecordingConnection()
    monkeypatch.setattr(ai_service, "db", lambda: connection)
    monkeypatch.setattr(ai_service, "guardrails_for", lambda _project: {"redactPii": False, "monthlyTokenBudget": 10**6})
    monkeypatch.setattr(ai_service, "require_ai_available", lambda: None)
    monkeypatch.setattr(ai_service, "monthly_ai_usage", lambda _project: 0)
    monkeypatch.setattr(ai_service, "run_security_chat", lambda _messages, _context: ("answer", {}, "security-model"))
    monkeypatch.setattr(ai_service, "audit", lambda *_args: None)

    result = ai_service.chat_for_user(
        "project-id",
        ChatIn(question="Is this finding exploitable?", finding_id="finding-id"),
        ("viewer-id", "viewer@example.com", "Viewer"),
    )

    assert result["answer"] == "answer"
    writes = [query for query, _ in connection.statements if not query.lstrip().lower().startswith("select")]
    assert writes
    assert all(
        query.startswith(("insert into ai_conversations", "insert into ai_chat_messages", "update ai_conversations"))
        for query in writes
    )
    finding_query, finding_params = next(
        (query, params) for query, params in connection.statements if "from findings" in query
    )
    assert "where project_id=%s and id=%s" in finding_query
    assert finding_params == ["project-id", "finding-id"]
