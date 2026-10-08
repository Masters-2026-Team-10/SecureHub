import os
import sys
import uuid
from unittest.mock import patch

import pytest
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
SCANS_SERVICE = os.path.join(ROOT, "backend", "services", "scans")
sys.path.insert(0, SHARED)
sys.path.insert(0, SCANS_SERVICE)

import scans_service
from securehub.models import ScanProfileIn


class FakeCursor:
    def __init__(self, row=None):
        self.row = row
        self.statements = []

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return self.row


class FakeConnection:
    def __init__(self, row=None):
        self.cursor = FakeCursor(row)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def execute(self, query, params=()):
        return self.cursor.execute(query, params)

    def fetchone(self):
        return self.cursor.fetchone()


def test_scan_profile_json_preserves_public_field_names():
    value = uuid.uuid4()
    result = scans_service.scan_profile_json(
        (value, "SAST", "Repository", None, None, "MANUAL", 2, 1, True, False, None, None, None)
    )

    assert result == {
        "id": value,
        "scanType": "SAST",
        "name": "Repository",
        "repositoryId": None,
        "targetUrl": None,
        "frequency": "MANUAL",
        "scheduleHour": 2,
        "scheduleDay": 1,
        "enabled": True,
        "authorizationConfirmed": False,
        "nextRunAt": None,
        "updatedAt": None,
        "repositoryName": None,
    }


def test_validate_repository_scan_profile_requires_approved_repository():
    payload = ScanProfileIn(
        scan_type="SAST",
        name="Repository",
        repository_id=str(uuid.uuid4()),
    )
    connection = FakeConnection()
    with patch.dict(os.environ, {"SEMGREP_WORKER_URL": "http://semgrep"}, clear=False):
        with patch.object(scans_service, "db", return_value=connection):
            with pytest.raises(HTTPException) as error:
                scans_service.validate_scan_profile("project-id", payload)

    assert error.value.status_code == 404
    assert connection.cursor.statements[0][0].startswith("select 1 from repositories")


def test_validate_website_scan_profile_normalizes_authorized_target():
    payload = ScanProfileIn(
        scan_type="DAST",
        name="Website",
        target_url="https://example.com/",
        authorization_confirmed=True,
    )
    with patch.dict(os.environ, {"ZAP_WORKER_URL": "http://zap"}, clear=False):
        with patch.object(scans_service, "validate_scan_target_url", return_value="https://example.com") as validator:
            repository_id, target_url = scans_service.validate_scan_profile("project-id", payload)

    assert repository_id is None
    assert target_url == "https://example.com"
    validator.assert_called_once_with("https://example.com/")


def test_disabled_profile_has_no_next_run():
    payload = ScanProfileIn(
        scan_type="SAST",
        name="Repository",
        repository_id=str(uuid.uuid4()),
        enabled=False,
    )

    with patch.object(scans_service, "calculate_next_schedule") as calculate:
        assert scans_service.profile_next(payload) is None

    calculate.assert_not_called()


def test_scan_runtime_start_is_idempotent_and_shutdown_joins_scheduler():
    runtime = scans_service.ScanRuntime()

    class FakeThread:
        def __init__(self, **kwargs):
            self.target = kwargs["target"]
            self.started = False
            self.joined = False

        def start(self):
            self.started = True

        def is_alive(self):
            return self.started and not self.joined

        def join(self):
            self.joined = True

    with patch.object(scans_service.threading, "Thread", side_effect=FakeThread) as thread:
        runtime.start()
        runtime.start()
        assert thread.call_count == 1
        runtime.stop()

    assert runtime.stop_event.is_set()


def test_scan_runtime_rejects_new_jobs_after_shutdown():
    runtime = scans_service.ScanRuntime()
    runtime.stop()

    with pytest.raises(RuntimeError, match="shutting down"):
        runtime.submit(lambda: None)
