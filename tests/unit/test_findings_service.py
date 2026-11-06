import os
import sys
from collections import namedtuple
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


def named(**fields):
    """A psycopg-style named row whose fields mirror the SQL column aliases."""
    return namedtuple("Row", fields)(*fields.values())


def actor_row(user_id="user-id"):
    return namedtuple("Actor", "id email display_name")(user_id, "member@example.com", "Member")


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


class RoutingCursor(FakeCursor):
    """Return a queued result per execute so multi-query functions can be exercised."""

    def __init__(self, results):
        super().__init__()
        self.results = list(results)

    def execute(self, query, params=()):
        self.statements.append((query, params))
        self._next = self.results.pop(0) if self.results else None
        return self

    def fetchone(self):
        return self._next

    def fetchall(self):
        return self._next or []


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
                named(
                    id="finding-id",
                    scan_id="scan-id",
                    scanner="semgrep",
                    rule_id="rule-id",
                    title="Title",
                    severity="HIGH",
                    location="app.py:4",
                    review_state="NEEDS_REVIEW",
                    assignee=None,
                    evidence={"line": 4},
                )
            ]
        )
    )
    with patch.object(findings_service, "membership", return_value=(actor_row(), "OWNER")):
        with patch.object(findings_service, "db", return_value=connection):
            result = findings_service.list_findings(
                "project-id",
                "credential",
                severity="high",
                limit=500,
                offset=3,
            )

    assert result == [
        {
            "id": "finding-id",
            "scanId": "scan-id",
            "scanner": "semgrep",
            "ruleId": "rule-id",
            "title": "Title",
            "severity": "HIGH",
            "location": "app.py:4",
            "reviewState": "NEEDS_REVIEW",
            "assignee": None,
            "evidence": {"line": 4},
        }
    ]
    query, params = connection.cursor.statements[0]
    assert "severity=%s" in query
    assert params[-2:] == [100, 3]


def test_project_insights_projects_every_alias():
    cursor = RoutingCursor(
        [
            named(total=10, needs_review=4, high_priority=2, mean_time_to_remediate_hours=3.14),
            named(reopened=1),
            [named(rule_id="r1", title="T", runs=3)],
            [named(source="repo", findings=5, high_priority=1)],
            [
                named(
                    id="f1",
                    scan_id="s1",
                    target_type="REPOSITORY",
                    scanner="semgrep",
                    rule_id="r1",
                    title="T",
                    severity="HIGH",
                    location="app.py:4",
                    review_state="NEEDS_REVIEW",
                    assignee="member@example.com",
                )
            ],
        ]
    )
    connection = FakeConnection(cursor)
    with patch.object(findings_service, "membership", return_value=(actor_row(), "OWNER")):
        with patch.object(findings_service, "db", return_value=connection):
            result = findings_service.project_insights("project-id", "credential")

    assert result["total"] == 10
    assert result["needsReview"] == 4
    assert result["highPriority"] == 2
    assert result["meanTimeToRemediateHours"] == 3.1
    assert result["reopened"] == 1
    assert result["recurring"] == [{"ruleId": "r1", "title": "T", "scanCount": 3}]
    assert result["sourceRisk"] == [{"source": "repo", "findings": 5, "highPriority": 1}]
    assert result["priorityFindings"] == [
        {
            "id": "f1",
            "scanId": "s1",
            "targetType": "REPOSITORY",
            "scanner": "semgrep",
            "ruleId": "r1",
            "title": "T",
            "severity": "HIGH",
            "location": "app.py:4",
            "reviewState": "NEEDS_REVIEW",
            "assignee": "member@example.com",
        }
    ]
    counts_query = cursor.statements[0][0]
    assert "as total" in counts_query
    assert "as needs_review" in counts_query
    assert "as high_priority" in counts_query


def test_governance_projects_every_alias():
    cursor = RoutingCursor(
        [
            named(repositories=1, scan_configurations=2, scans=3, findings=4, analyses=5),
            [
                named(
                    id="a1",
                    action="SCAN",
                    resource_type="scan",
                    resource_id="s1",
                    metadata={},
                    created_at="2026-11-01",
                    email="member@example.com",
                )
            ],
        ]
    )
    connection = FakeConnection(cursor)
    with patch.object(findings_service, "membership", return_value=(actor_row(), "OWNER")):
        with patch.object(findings_service, "db", return_value=connection):
            with patch.object(findings_service, "get_ai_provider_details", return_value=[]):
                with patch.object(findings_service, "get_ai_guardrails", return_value={}):
                    result = findings_service.governance("project-id", "credential")

    assert result["lineage"] == {
        "repositories": 1,
        "scanConfigurations": 2,
        "scans": 3,
        "findings": 4,
        "analyses": 5,
    }
    assert result["auditLogs"] == [
        {
            "id": "a1",
            "action": "SCAN",
            "resourceType": "scan",
            "resourceId": "s1",
            "metadata": {},
            "createdAt": "2026-11-01",
            "actor": "member@example.com",
        }
    ]
    lineage_query = cursor.statements[0][0]
    assert "as repositories" in lineage_query
    assert "as analyses" in lineage_query


def test_update_finding_records_state_transition_and_audit():
    connection = FakeConnection(
        SequenceCursor(
            [
                named(review_state="NEEDS_REVIEW"),
                ("member-id",),
                named(id="finding-id", review_state="ACCEPTED", assignee="member@example.com"),
            ]
        )
    )
    payload = FindingUpdateIn(review_state="ACCEPTED", assignee="member@example.com")
    with patch.object(findings_service, "membership", return_value=(actor_row(), "EDITOR")):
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
    with patch.object(findings_service, "membership", return_value=(actor_row(), "EDITOR")):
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
    with patch.object(findings_service, "membership", return_value=(actor_row(), "EDITOR")):
        with patch.object(findings_service, "db", return_value=connection):
            with pytest.raises(HTTPException) as error:
                findings_service.add_comment(
                    "project-id",
                    "finding-id",
                    CommentIn(body="comment"),
                    "credential",
                )

    assert error.value.status_code == 404
