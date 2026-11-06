import os
import sys
from collections import namedtuple
from unittest.mock import patch

import pytest
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
TELEGRAM_SERVICE = os.path.join(ROOT, "backend", "services", "telegram")
sys.path.insert(0, SHARED)
sys.path.insert(0, TELEGRAM_SERVICE)

from backend.domains.telegram import telegram_service


def named(**fields):
    """A psycopg-style named row whose fields mirror the SQL column names."""
    return namedtuple("Row", fields)(*fields.values())


def actor_row(user_id: str):
    return namedtuple("Actor", "id email display_name")(user_id, "owner@demo.local", "Owner")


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


class FakeConnection:
    def __init__(self, cursor):
        self.cursor = cursor

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def execute(self, query, params=()):
        return self.cursor.execute(query, params)


def test_project_status_maps_connection_state():
    connection = FakeConnection(FakeCursor(row=named(username="secure-bot", linked_at="linked")))
    with patch.object(telegram_service, "membership", return_value=(actor_row("user-id"), "VIEWER")):
        with patch.object(telegram_service, "db", return_value=connection):
            with patch.dict(os.environ, {"TELEGRAM_BOT_TOKEN": "configured"}):
                result = telegram_service.project_status("project-id", "credential")

    assert result == {
        "configured": True,
        "connected": True,
        "username": "secure-bot",
        "linkedAt": "linked",
    }


def test_create_link_requires_bot_configuration():
    with patch.object(telegram_service, "membership", return_value=(("user-id",), "VIEWER")):
        with patch.dict(os.environ, {}, clear=True):
            with pytest.raises(HTTPException) as error:
                telegram_service.create_link("project-id", "credential")

    assert error.value.status_code == 503


def test_handle_webhook_rejects_wrong_secret_without_processing():
    with patch.dict(
        os.environ,
        {"TELEGRAM_MODE": "webhook", "TELEGRAM_WEBHOOK_SECRET": "expected"},
    ):
        with patch.object(telegram_service, "telegram_process") as process:
            with pytest.raises(HTTPException) as error:
                telegram_service.handle_webhook({}, "wrong")

    assert error.value.status_code == 403
    process.assert_not_called()


def test_telegram_start_repository_scan_uses_scans_service_boundary():
    project = named(id="project-id", name="Project", role="OWNER")
    with patch.object(telegram_service, "telegram_project_from_text", return_value=project):
        with patch.object(telegram_service, "_internal_post", return_value={"status": "QUEUED"}) as post:
            result = telegram_service.telegram_start_repository_scan(
                "user-id",
                "scan https://github.com/example/repository",
            )

    assert "queued a code security scan" in result
    post.assert_called_once()
    assert post.call_args.args[:2] == (
        "SCANS_SERVICE_URL",
        "/api/internal/scans/projects/project-id/telegram",
    )


def test_telegram_scan_summary_handles_missing_scan():
    result = telegram_service.telegram_scan_summary(None)

    assert "couldn't find a scan" in result


def test_telegram_runtime_start_is_idempotent_and_shutdown_joins_worker():
    runtime = telegram_service.TelegramRuntime()

    class FakeThread:
        def __init__(self, **kwargs):
            self.started = False
            self.joined = False

        def start(self):
            self.started = True

        def is_alive(self):
            return self.started and not self.joined

        def join(self):
            self.joined = True

    with patch.dict(os.environ, {"TELEGRAM_BOT_TOKEN": "configured"}):
        with patch.object(telegram_service, "initialize_telegram") as initialize:
            with patch.object(
                telegram_service.threading, "Thread", side_effect=FakeThread
            ) as thread:
                runtime.start()
                runtime.start()
                runtime.stop()

    initialize.assert_called_once()
    assert thread.call_count == 1


def test_telegram_worker_stops_before_polling_when_signalled():
    stop_event = telegram_service.threading.Event()
    stop_event.set()

    with patch.object(telegram_service, "telegram_call") as telegram_call:
        telegram_service.telegram_worker(stop_event)

    telegram_call.assert_not_called()


class RoutingCursor:
    """Return rows by SQL keyword so telegram_process can be exercised end to end."""

    def __init__(self, responses):
        self.responses = list(responses)
        self.statements = []
        self._result = None

    def execute(self, query, params=()):
        self.statements.append((query, params))
        self._result = self.responses.pop(0) if self.responses else None
        return self

    def fetchone(self):
        return self._result

    def fetchall(self):
        return self._result or []


def _start_update(text: str, chat_id: int = 42) -> dict:
    return {
        "message": {
            "chat": {"id": chat_id},
            "from": {"id": chat_id, "username": "tester"},
            "text": text,
        }
    }


def test_telegram_process_start_token_is_idempotent_after_use():
    user_id = "11111111-1111-1111-1111-111111111111"
    cursor = RoutingCursor(
        responses=[
            named(user_id=user_id, used_at="already-used"),
            named(user_id=user_id),
        ]
    )
    connection = FakeConnection(cursor)

    with patch.object(telegram_service, "db", return_value=connection):
        with patch.object(telegram_service, "telegram_send") as send:
            telegram_service.telegram_process(_start_update("/start used-token"))

    send.assert_called_once_with(42, telegram_service.CONNECTED_WELCOME)
    assert not any("insert into telegram_connections" in query for query, _ in cursor.statements)


def test_telegram_process_start_without_token_welcomes_linked_chat():
    cursor = RoutingCursor(responses=[named(user_id="11111111-1111-1111-1111-111111111111")])
    connection = FakeConnection(cursor)

    with patch.object(telegram_service, "db", return_value=connection):
        with patch.object(telegram_service, "telegram_send") as send:
            telegram_service.telegram_process(_start_update("/start"))

    send.assert_called_once_with(42, telegram_service.CONNECTED_WELCOME)


def test_telegram_process_unknown_token_stays_invalid_when_unlinked():
    cursor = RoutingCursor(responses=[None, None])
    connection = FakeConnection(cursor)

    with patch.object(telegram_service, "db", return_value=connection):
        with patch.object(telegram_service, "telegram_send") as send:
            telegram_service.telegram_process(_start_update("/start missing-token"))

    send.assert_called_once_with(42, telegram_service.INVALID_LINK_MESSAGE)


def test_telegram_process_unknown_token_welcomes_when_already_linked():
    user_id = "11111111-1111-1111-1111-111111111111"
    cursor = RoutingCursor(responses=[None, named(user_id=user_id)])
    connection = FakeConnection(cursor)

    with patch.object(telegram_service, "db", return_value=connection):
        with patch.object(telegram_service, "telegram_send") as send:
            telegram_service.telegram_process(_start_update("/start expired-token"))

    send.assert_called_once_with(42, telegram_service.CONNECTED_WELCOME)


def test_telegram_process_start_token_links_fresh_token():
    user_id = "11111111-1111-1111-1111-111111111111"
    cursor = RoutingCursor(
        responses=[
            named(user_id=user_id, used_at=None),
            None,
            None,
            None,
            None,
        ]
    )
    connection = FakeConnection(cursor)

    with patch.object(telegram_service, "db", return_value=connection):
        with patch.object(telegram_service, "telegram_send") as send:
            telegram_service.telegram_process(_start_update("/start fresh-token"))

    send.assert_called_once_with(42, telegram_service.CONNECTED_WELCOME)
    assert any("insert into telegram_connections" in query for query, _ in cursor.statements)
    assert any(
        "update telegram_link_tokens set used_at=now()" in query for query, _ in cursor.statements
    )


SHOP = ("6f1c1a52-6b1e-4a3e-9d55-3d0c1d6d5a10", "Shop")


class RoleScriptedConnection:
    def __init__(self, role):
        self.role = role
        self.query = ""

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, query, params=()):
        self.query = query
        return self

    def fetchone(self):
        return (self.role,) if self.query.startswith("select role") else None


@pytest.mark.parametrize(("role", "queued"), [("VIEWER", False), ("EDITOR", True), ("OWNER", True)])
def test_telegram_scan_from_chat_needs_editor(role, queued):
    with patch.object(telegram_service, "telegram_projects", return_value=[SHOP + (role,)]):
        with patch.object(telegram_service, "db", return_value=RoleScriptedConnection(role)):
            with patch.object(telegram_service, "_internal_post", return_value={"status": "QUEUED"}) as post:
                result = telegram_service.telegram_start_repository_scan(
                    "user-id", "scan https://github.com/example/repository in Shop"
                )

    assert post.called is queued
    if not queued:
        assert result.startswith("Which project should I use?")


def test_telegram_questions_are_answered_for_viewers():
    with patch.object(telegram_service, "telegram_projects", return_value=[SHOP + ("VIEWER",)]):
        with patch.object(telegram_service, "db", return_value=RoleScriptedConnection("VIEWER")):
            project = telegram_service.telegram_project_from_text("user-id", "explain the findings in Shop")

    assert project[:2] == SHOP
