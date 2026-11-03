import os
import sys
import uuid
from unittest.mock import patch

import pytest
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
SCANS_SERVICE = os.path.join(ROOT, "backend", "domains", "scans")
sys.path.insert(0, SHARED)
sys.path.insert(0, SCANS_SERVICE)

from backend.domains.scans import scans_service
from backend.domains.scans.schemas import ScanProfileIn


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


class DeleteProfileCursor(FakeCursor):
    def fetchall(self):
        return [
            (uuid.uuid4(), "QUEUED", "QUEUED"),
            (uuid.uuid4(), "RUNNING", "RUNNING"),
        ]


class DeleteProfileConnection(FakeConnection):
    def __init__(self):
        self.cursor = DeleteProfileCursor((uuid.uuid4(),))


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


def test_delete_scan_profile_cancels_active_work_and_audits_deletion():
    connection = DeleteProfileConnection()
    profile_id = uuid.uuid4()

    with patch.object(scans_service, "db", return_value=connection):
        result = scans_service.delete_scan_profile(
            "project-id", str(profile_id), (uuid.uuid4(), "OWNER")
        )

    assert result == {"cancelled": 1, "cancellationRequested": 1}
    statements = [query.lower() for query, _ in connection.cursor.statements]
    assert any("update scan_jobs set state='cancelled'" in query for query in statements)
    assert any("update scan_jobs set state='cancellation_requested'" in query for query in statements)
    assert any("delete from scan_profiles" in query for query in statements)
    assert any("insert into audit_logs" in query for query in statements)


def test_delete_scan_profile_rejects_invalid_profile_id():
    with pytest.raises(HTTPException) as error:
        scans_service.delete_scan_profile("project-id", "not-a-uuid", None)

    assert error.value.status_code == 404


def test_validate_repository_scan_profile_requires_approved_repository():
    payload = ScanProfileIn(
        scan_type="SAST",
        name="Repository",
        repository_id=str(uuid.uuid4()),
    )
    connection = FakeConnection()
    with patch.dict(os.environ, {"RABBITMQ_URL": "amqp://guest:guest@localhost:5672/%2F"}, clear=False):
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
    with patch.dict(os.environ, {"RABBITMQ_URL": "amqp://guest:guest@localhost:5672/%2F"}, clear=False):
        with patch.object(scans_service, "validate_scan_target_url", return_value="https://example.com") as validator:
            repository_id, target_url = scans_service.validate_scan_profile("project-id", payload)

    assert repository_id is None
    assert target_url == "https://example.com"
    validator.assert_called_once_with("https://example.com/")


def test_validate_scan_profile_requires_rabbitmq():
    payload = ScanProfileIn(
        scan_type="SAST",
        name="Repository",
        repository_id=str(uuid.uuid4()),
    )

    with patch.dict(os.environ, {"RABBITMQ_URL": ""}, clear=False):
        with patch.object(scans_service, "db") as database:
            with pytest.raises(HTTPException) as error:
                scans_service.validate_scan_profile("project-id", payload)

    assert error.value.status_code == 503
    assert error.value.detail == "scanner queue is not configured"
    database.assert_not_called()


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
    created_threads = []

    class FakeThread:
        def __init__(self, **kwargs):
            self.target = kwargs["target"]
            self.args = kwargs["args"]
            self.started = False
            self.joined = False
            created_threads.append(self)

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

    assert created_threads[0].joined
    assert created_threads[0].args[0].is_set()


def test_scan_runtime_can_restart_scheduler_after_shutdown():
    runtime = scans_service.ScanRuntime()
    created_threads = []

    class FakeThread:
        def __init__(self, **kwargs):
            self.args = kwargs["args"]
            self.started = False
            self.joined = False
            created_threads.append(self)

        def start(self):
            self.started = True

        def is_alive(self):
            return self.started and not self.joined

        def join(self):
            self.joined = True

    with patch.object(scans_service.threading, "Thread", side_effect=FakeThread) as thread:
        runtime.start()
        runtime.stop()
        runtime.start()
        assert thread.call_count == 2
        assert created_threads[1].args[0] is created_threads[0].args[0]
        assert not created_threads[1].args[0].is_set()
        runtime.stop()

    assert all(item.joined for item in created_threads)


def test_scanner_warnings_returns_only_bounded_counts():
    assert scans_service.scanner_warnings(None) is None
    assert scans_service.scanner_warnings([]) is None
    assert scans_service.scanner_warnings({"count": 0}) is None
    assert scans_service.scanner_warnings(
        {"count": 34, "syntax": 31, "timeouts": 3, "other": 0}
    ) == {"count": 34, "syntax": 31, "timeouts": 3, "other": 0}


def test_scanner_warnings_ignores_untrusted_values():
    assert scans_service.scanner_warnings(
        {"count": 2, "syntax": True, "timeouts": -3, "other": "many"}
    ) == {"count": 2, "syntax": 0, "timeouts": 0, "other": 0}
