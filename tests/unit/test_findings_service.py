import os
import sys
from unittest.mock import patch

import pytest
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
FINDINGS_SERVICE = os.path.join(ROOT, "backend", "domains", "findings")
sys.path.insert(0, SHARED)
sys.path.insert(0, FINDINGS_SERVICE)

from backend.domains.findings import findings_service
from backend.domains.findings.schemas import CommentIn, FindingUpdateIn


class FakeCursor:
    def __init__(self, row=None, rows=None):
        self.row = row
        self.rows = rows or []
        self.statements = []

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class SequenceCursor(FakeCursor):
    def __init__(self, results):
        super().__init__()
        self.results = list(results)

    def fetchone(self):
        return self.results.pop(0)


class FakeConnection:
    def __init__(self, cursor):
        self.cursor = cursor

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def execute(self, query, params=()):
        return self.cursor.execute(query, params)


def test_list_findings_clamps_limit_and_maps_rows():
    connection = FakeConnection(
        FakeCursor(
            rows=[
                (
                    "finding-id",
                    "scan-id",
                    "semgrep",
                    "rule-id",
                    "Title",
                    "HIGH",
                    "app.py:4",
                    "NEEDS_REVIEW",
                    None,
                    {"line": 4},
                )
            ]
        )
    )
    with patch.object(findings_service, "membership", return_value=(("user-id",), "OWNER")):
        with patch.object(findings_service, "db", return_value=connection):
            result = findings_service.list_findings(
                "project-id",
                "credential",
                severity="high",
                limit=500,
                offset=3,
            )

    assert result[0]["scanId"] == "scan-id"
    assert result[0]["reviewState"] == "NEEDS_REVIEW"
    query, params = connection.cursor.statements[0]
    assert "severity=%s" in query
    assert params[-2:] == [100, 3]


def test_update_finding_records_state_transition_and_audit():
    connection = FakeConnection(
        SequenceCursor(
            [
                ("NEEDS_REVIEW",),
                ("member-id",),
                ("finding-id", "ACCEPTED", "member@example.com"),
            ]
        )
    )
    payload = FindingUpdateIn(review_state="ACCEPTED", assignee="member@example.com")
    with patch.object(findings_service, "membership", return_value=(("user-id",), "EDITOR")):
        with patch.object(findings_service, "db", return_value=connection):
            with patch.object(findings_service, "audit") as audit:
                result = findings_service.update_finding(
                    "project-id",
                    "finding-id",
                    payload,
                    "credential",
                )

    assert result == {
        "id": "finding-id",
        "reviewState": "ACCEPTED",
        "assignee": "member@example.com",
    }
    assert any("insert into finding_events" in query for query, _ in connection.cursor.statements)
    audit.assert_called_once()


def test_update_finding_requires_a_mutation():
    with patch.object(findings_service, "membership", return_value=(("user-id",), "EDITOR")):
        with pytest.raises(HTTPException) as error:
            findings_service.update_finding(
                "project-id",
                "finding-id",
                FindingUpdateIn(),
                "credential",
            )

    assert error.value.status_code == 400


def test_add_comment_rejects_unknown_finding():
    connection = FakeConnection(FakeCursor(row=None))
    with patch.object(findings_service, "membership", return_value=(("user-id",), "EDITOR")):
        with patch.object(findings_service, "db", return_value=connection):
            with pytest.raises(HTTPException) as error:
                findings_service.add_comment(
                    "project-id",
                    "finding-id",
                    CommentIn(body="comment"),
                    "credential",
                )

    assert error.value.status_code == 404
