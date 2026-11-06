import os
import sys
import uuid
from collections import namedtuple
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
SCANS_SERVICE = os.path.join(ROOT, "backend", "domains", "scans")
sys.path.insert(0, SHARED)
sys.path.insert(0, SCANS_SERVICE)

from backend.domains.scans import orchestration, scans_service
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
            _named(id=uuid.uuid4(), status="QUEUED", state="QUEUED"),
            _named(id=uuid.uuid4(), status="RUNNING", state="RUNNING"),
        ]


class DeleteProfileConnection(FakeConnection):
    def __init__(self):
        self.cursor = DeleteProfileCursor((uuid.uuid4(),))


def test_scan_profile_json_preserves_public_field_names():
    value = uuid.uuid4()
    result = scans_service.scan_profile_json(
        _named(
            id=value, scan_type="SAST", name="Repository", repository_id=None,
            target_url=None, frequency="MANUAL", schedule_hour=2, schedule_day=1,
            enabled=True, authorization_confirmed=False, next_run_at=None,
            updated_at=None, repository_name=None,
        )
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
            "project-id", str(profile_id), _named(id=uuid.uuid4(), email="owner@example.com", display_name="Owner")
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


def _named(**fields):
    return namedtuple("Row", fields.keys())(*fields.values())


class RecordingCursor:
    def __init__(self, results):
        self.results = list(results)
        self.statements = []
        self.rowcount = 1
        self._current = None

    def execute(self, query, params=()):
        self.statements.append(query)
        self._current = self.results.pop(0) if self.results else None
        return self

    def fetchone(self):
        return self._current

    def fetchall(self):
        return self._current or []


class RecordingConnection:
    def __init__(self, results):
        self.cursor = RecordingCursor(results)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def execute(self, query, params=()):
        return self.cursor.execute(query, params)

    def fetchone(self):
        return self.cursor.fetchone()

    def fetchall(self):
        return self.cursor.fetchall()


def _future():
    return datetime.now(timezone.utc) + timedelta(seconds=60)


def test_claim_job_locks_job_and_scan_rows():
    job_id, scan_id, attempt_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    job = _named(
        id=job_id, scan_id=scan_id, job_type="SAST", target_snapshot={"branch": "main"},
        attempt_count=0, max_attempts=3, fencing_counter=4, hard_deadline_at=_future(),
        state="QUEUED", status="QUEUED",
    )
    connection = RecordingConnection([job, None, None, None])
    with patch.object(orchestration, "db", return_value=connection):
        result = orchestration.claim_job(str(job_id), "worker-1", "SAST")

    assert result["fencingToken"] == 5
    assert result["attemptNumber"] == 1
    assert result["jobId"] == str(job_id)
    assert result["scanId"] == str(scan_id)
    assert connection.cursor.statements[0].endswith("for update of j,s")


def test_heartbeat_locks_job_and_attempt_rows_with_aliased_states():
    job_id, attempt_id = uuid.uuid4(), uuid.uuid4()
    row = _named(
        job_state="RUNNING", current_attempt_id=attempt_id, fencing_counter=2,
        cancel_requested_at=None, hard_deadline_at=_future(), attempt_state="RUNNING",
        lease_expires_at=_future(),
    )
    connection = RecordingConnection([row, None])
    with patch.object(orchestration, "db", return_value=connection):
        result = orchestration.heartbeat(str(job_id), str(attempt_id), 2)

    assert result == {"active": True, "cancellationRequested": False, "deadlineExceeded": False}
    statement = connection.cursor.statements[0]
    assert "j.state as job_state" in statement
    assert "a.state as attempt_state" in statement
    assert statement.endswith("for update of j,a")


def test_accept_result_locks_rows_and_outbox_deduplication():
    job_id, scan_id, project_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    attempt_id = uuid.uuid4()
    row = _named(
        id=job_id, scan_id=scan_id, job_state="RUNNING", current_attempt_id=attempt_id,
        fencing_counter=2, attempt_count=1, max_attempts=3, hard_deadline_at=_future(),
        cancel_requested_at=None, project_id=project_id, attempt_state="RUNNING",
        lease_expires_at=_future(),
    )
    connection = RecordingConnection([None, row, None, None, None, None, None, None])
    with patch.object(orchestration, "db", return_value=connection):
        result = orchestration.accept_result(
            str(job_id),
            str(attempt_id),
            2,
            "SUCCEEDED",
            {"outcome": "SUCCEEDED", "findings": [], "scanner": "semgrep", "parserVersion": "v1"},
            {"ok": True},
        )

    assert result == {"accepted": True, "acceptanceStatus": "ACCEPTED", "duplicate": False}
    job_statement = connection.cursor.statements[1]
    assert "j.state as job_state" in job_statement
    assert "a.state as attempt_state" in job_statement
    assert job_statement.endswith("for update of j,s,a")
    assert "on conflict(deduplication_key) do nothing" in connection.cursor.statements[-1]


def test_request_cancel_locks_scan_and_job_rows():
    job_id = uuid.uuid4()
    row = _named(status="RUNNING", id=job_id, state="RUNNING")
    connection = RecordingConnection([row, None, None])
    with patch.object(orchestration, "db", return_value=connection):
        status = orchestration.request_cancel(str(uuid.uuid4()), str(uuid.uuid4()))

    assert status == "CANCELLATION_REQUESTED"
    assert connection.cursor.statements[0].endswith("for update of s,j")


def test_mark_findings_ingested_locks_state_and_uses_inbox_returning():
    event_id, scan_id, project_id, attempt_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    event = {
        "eventId": str(event_id),
        "eventType": "FindingsIngested",
        "eventVersion": 1,
        "projectId": str(project_id),
        "scanId": str(scan_id),
        "attemptId": str(attempt_id),
        "outcome": "SUCCEEDED",
        "findingCount": 3,
    }
    result_row = _named(
        status="PROCESSING_RESULTS", state="PROCESSING_RESULTS",
        outcome="SUCCEEDED", acceptance_status="ACCEPTED",
    )
    connection = RecordingConnection([None, result_row, _named(event_id=event_id), None, None, None])
    with patch.object(orchestration, "db", return_value=connection):
        assert orchestration.mark_findings_ingested(event) is True

    statements = connection.cursor.statements
    assert statements[1].endswith("for update of s,j")
    assert "on conflict do nothing returning event_id" in statements[2]


def test_recover_expired_attempts_locks_each_skip_locked_sweep():
    overdue_row = _named(id=uuid.uuid4(), scan_id=uuid.uuid4(), project_id=uuid.uuid4())
    due_row = _named(
        id=uuid.uuid4(), scan_id=uuid.uuid4(), job_type="DAST", correlation_id="correlation-1",
    )
    connection = RecordingConnection([
        [overdue_row], None, None, None,
        [],
        [],
        [due_row],
        _named(dispatch_count=1),
        None, None, None,
    ])
    with patch.object(orchestration, "db", return_value=connection):
        recovered = orchestration.recover_expired_attempts()

    assert recovered == 2
    statements = connection.cursor.statements
    assert statements[0].endswith("for update of j,s skip locked")
    assert statements[4].endswith("for update of a,j,s skip locked")
    assert statements[5].endswith("for update of o skip locked")
    assert statements[6].endswith("for update of j skip locked")
    assert "select count(*) as dispatch_count" in statements[7]


def test_scan_attempts_maps_named_columns():
    attempt_id = uuid.uuid4()
    row = _named(
        id=attempt_id, attempt_number=1, worker_id="worker-1", fencing_token=3,
        state="SUCCEEDED", lease_expires_at=None, started_at=None, last_heartbeat_at=None,
        finished_at=None, failure_code=None, failure_reason=None, outcome="SUCCEEDED",
        acceptance_status="ACCEPTED", sha256=" abc ", size_bytes=12, received_at=None,
    )
    connection = RecordingConnection([[row]])
    with patch.object(orchestration, "db", return_value=connection):
        result = orchestration.scan_attempts(str(uuid.uuid4()), str(uuid.uuid4()))

    assert result[0]["id"] == attempt_id
    assert result[0]["status"] == "SUCCEEDED"
    assert result[0]["rawReportSha256"] == "abc"
    assert result[0]["rawReportSizeBytes"] == 12
