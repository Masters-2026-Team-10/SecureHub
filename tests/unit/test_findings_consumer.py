import os
import sys
import uuid
from unittest.mock import patch

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
sys.path.insert(0, SHARED)

from backend.domains.findings import findings_consumer


class FakeCursor:
    def __init__(self, row=None):
        self.row = row

    def fetchone(self):
        return self.row


class FakeConnection:
    """Dispatch by statement, mirroring the consumer's four queries."""

    def __init__(self, accepted_row, inbox_row, finding_rows):
        self.accepted_row = accepted_row
        self.inbox_row = inbox_row
        self.finding_rows = list(finding_rows)
        self.statements = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def execute(self, query, params=()):
        self.statements.append((query, params))
        if "from scan_attempt_results" in query:
            return FakeCursor(self.accepted_row)
        if "insert into inbox_events" in query:
            return FakeCursor(self.inbox_row)
        if "select payload_sha256 from inbox_events" in query:
            return FakeCursor(None)
        if "insert into findings" in query:
            return FakeCursor(self.finding_rows.pop(0))
        if "insert into outbox_events" in query:
            return FakeCursor(None)
        raise AssertionError(f"unexpected statement: {query}")


def _event(outcome="SUCCEEDED"):
    event_id, project_id, scan_id, attempt_id = (uuid.uuid4() for _ in range(4))
    event = {
        "eventId": str(event_id),
        "eventType": "FindingsIngestRequested",
        "eventVersion": 1,
        "occurredAt": "2026-12-15T00:00:00+00:00",
        "projectId": str(project_id),
        "scanId": str(scan_id),
        "jobId": str(uuid.uuid4()),
        "attemptId": str(attempt_id),
        "outcome": outcome,
    }
    return event, project_id, scan_id, attempt_id


def _normalized():
    return {
        "outcome": "SUCCEEDED",
        "scanner": "semgrep",
        "findings": [
            {"ruleId": "r1", "title": "First", "severity": "HIGH", "location": "a.py:1"},
            {"ruleId": "r2", "title": "Second", "severity": "LOW", "location": "b.py:2"},
        ],
    }


def test_process_event_inserts_findings_and_ingested_outbox_atomically():
    event, project_id, scan_id, attempt_id = _event()
    normalized = _normalized()
    connection = FakeConnection(
        accepted_row=(normalized, "SUCCEEDED", scan_id, project_id),
        inbox_row=(uuid.UUID(event["eventId"]),),
        finding_rows=[(uuid.uuid4(),), None],
    )

    with patch.object(findings_consumer, "connect", return_value=connection):
        findings_consumer.process_event(event)

    queries = [query for query, _ in connection.statements]
    assert any("insert into inbox_events" in query for query in queries)
    # Bare ON CONFLICT DO NOTHING: the database unique index (since 0026,
    # (project_id, scan_id, fingerprint)) decides; a duplicate fingerprint
    # for the same scan returns no row and is not counted as inserted.
    finding_inserts = [
        (query, params) for query, params in connection.statements if "insert into findings" in query
    ]
    assert len(finding_inserts) == 2
    for query, params in finding_inserts:
        assert "on conflict do nothing" in query
        assert params[0] == project_id
        assert params[1] == scan_id
        assert params[8] == attempt_id
    outbox = [params for query, params in connection.statements if "insert into outbox_events" in query]
    assert len(outbox) == 1
    assert outbox[0][2] == f"findings-ingested:{attempt_id}"


def test_process_event_duplicate_delivery_is_a_noop():
    event, project_id, scan_id, _attempt_id = _event()
    connection = FakeConnection(
        accepted_row=(_normalized(), "SUCCEEDED", scan_id, project_id),
        inbox_row=None,
        finding_rows=[],
    )

    with patch.object(findings_consumer, "connect", return_value=connection):
        findings_consumer.process_event(event)

    queries = [query for query, _ in connection.statements]
    assert not any("insert into findings" in query for query in queries)
    assert not any("insert into outbox_events" in query for query in queries)
