import os
import sys
from collections import namedtuple
from unittest.mock import patch

import pytest
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
NOTIFICATIONS_SERVICE = os.path.join(ROOT, "backend", "domains", "notifications")
sys.path.insert(0, SHARED)
sys.path.insert(0, NOTIFICATIONS_SERVICE)

from backend.domains.notifications import notifications_service
from backend.domains.notifications.schemas import PreferenceIn


class FakeCursor:
    def __init__(self, row=None, rows=None, rowcount=0):
        self.row = row
        self.rows = rows or []
        self.rowcount = rowcount
        self.statements = []

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class SequenceCursor(FakeCursor):
    def __init__(self, one_results, rows=None, rowcount=0):
        super().__init__(rows=rows, rowcount=rowcount)
        self.one_results = list(one_results)

    def fetchone(self):
        return self.one_results.pop(0)


class FakeConnection:
    def __init__(self, cursor):
        self.cursor = cursor

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def execute(self, query, params=()):
        return self.cursor.execute(query, params)


def named(**fields):
    return namedtuple("Row", fields.keys())(*fields.values())


def test_list_notifications_maps_preferences_and_rows():
    connection = FakeConnection(
        SequenceCursor(
            [named(in_app=True, telegram=True, scan_completed=False, high_findings=True)],
            rows=[named(id="id", kind="SCAN_COMPLETED", title="Title", body="Body",
                        link="/scans/id", read_at=None, created_at="created")],
        )
    )
    with patch.object(notifications_service, "membership", return_value=(named(id="user-id"), "VIEWER")):
        with patch.object(notifications_service, "db", return_value=connection):
            result = notifications_service.list_notifications("project-id", "credential")

    assert result == {
        "preferences": {
            "inApp": True,
            "telegram": True,
            "scanCompleted": False,
            "highFindings": True,
        },
        "notifications": [
            {
                "id": "id",
                "kind": "SCAN_COMPLETED",
                "title": "Title",
                "body": "Body",
                "link": "/scans/id",
                "readAt": None,
                "createdAt": "created",
            }
        ],
    }
    assert len(connection.cursor.statements) == 2


def test_read_notification_rejects_unknown_project_notification():
    connection = FakeConnection(FakeCursor(row=None))
    with patch.object(notifications_service, "membership", return_value=(named(id="user-id"), "VIEWER")):
        with patch.object(notifications_service, "db", return_value=connection):
            with pytest.raises(HTTPException) as error:
                notifications_service.read_notification(
                    "project-id", "notification-id", "credential"
                )

    assert error.value.status_code == 404


def test_read_all_notifications_returns_updated_count():
    connection = FakeConnection(FakeCursor(rowcount=4))
    with patch.object(notifications_service, "membership", return_value=(named(id="user-id"), "VIEWER")):
        with patch.object(notifications_service, "db", return_value=connection):
            result = notifications_service.read_all_notifications("project-id", "credential")

    assert result == {"updated": 4}
    assert connection.cursor.statements[0][1] == ("project-id", "user-id")


def test_save_preferences_requires_telegram_configuration():
    payload = PreferenceIn(telegram=True)
    with patch.object(notifications_service, "membership", return_value=(named(id="user-id"), "EDITOR")):
        with patch.dict(os.environ, {}, clear=True):
            with pytest.raises(HTTPException) as error:
                notifications_service.save_preferences("project-id", payload, "credential")

    assert error.value.status_code == 400
    assert "Telegram is not configured" in error.value.detail


def test_save_preferences_persists_valid_in_app_preferences():
    connection = FakeConnection(FakeCursor())
    payload = PreferenceIn(in_app=False, scan_completed=False, high_findings=True)
    with patch.object(notifications_service, "membership", return_value=(named(id="user-id"), "EDITOR")):
        with patch.object(notifications_service, "db", return_value=connection):
            result = notifications_service.save_preferences("project-id", payload, "credential")

    assert result == {"saved": True}
    query, params = connection.cursor.statements[0]
    assert "insert into notification_preferences" in query
    assert params == ("project-id", "user-id", False, False, False, True)
