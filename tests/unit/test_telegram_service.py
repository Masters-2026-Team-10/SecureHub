import os
import sys
from unittest.mock import patch

import pytest
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
TELEGRAM_SERVICE = os.path.join(ROOT, "backend", "services", "telegram")
sys.path.insert(0, SHARED)
sys.path.insert(0, TELEGRAM_SERVICE)

from backend.domains.telegram import telegram_service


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
    connection = FakeConnection(FakeCursor(row=("secure-bot", "linked")))
    with patch.object(telegram_service, "membership", return_value=(("user-id",), "VIEWER")):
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
    project = ("project-id", "Project")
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
