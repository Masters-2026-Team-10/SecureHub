"""PostgreSQL-backed scanner job lifecycle and attempt fencing."""

from __future__ import annotations

import hashlib
import ipaddress
import json
import os
import random
import uuid
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlparse

from fastapi import HTTPException

from backend.shared.securehub.database import connect
from backend.shared.securehub.telemetry import scan_claims, scan_recoveries, scan_transitions, trace_headers

db = connect
EXCHANGE = "securehub.scanner"
MAX_RAW_REPORT_BYTES = int(os.getenv("RAW_SCAN_REPORT_MAX_BYTES", str(50 * 1024 * 1024)))
MAX_NORMALIZED_RESULT_BYTES = int(os.getenv("NORMALIZED_SCAN_RESULT_MAX_BYTES", str(50 * 1024 * 1024)))
LEASE_SECONDS = int(os.getenv("SCAN_LEASE_SECONDS", "60"))
HARD_DEADLINE_SECONDS = int(os.getenv("SCAN_HARD_DEADLINE_SECONDS", "600"))
DISPATCH_RETRY_SECONDS = int(os.getenv("SCAN_DISPATCH_RETRY_SECONDS", "300"))
EVENT_REDRIVE_SECONDS = int(os.getenv("SCAN_EVENT_REDRIVE_SECONDS", "300"))


def _canonical(value: Any) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def _insert_outbox(
    connection: Any,
    *,
    aggregate_id: uuid.UUID,
    event_type: str,
    routing_key: str,
    payload: dict[str, Any],
    deduplication_key: str,
) -> None:
    connection.execute(
        "insert into outbox_events(aggregate_type,aggregate_id,event_type,event_version,"
        "exchange_name,routing_key,payload,deduplication_key,trace_headers) "
        "values(%s,%s,%s,1,%s,%s,%s::jsonb,%s,%s::jsonb) on conflict(deduplication_key) do nothing",
        (
            "scan_job",
            aggregate_id,
            event_type,
            EXCHANGE,
            routing_key,
            json.dumps(payload),
            deduplication_key,
            json.dumps(trace_headers()),
        ),
    )


def _job_payload(job_id: uuid.UUID, scan_id: uuid.UUID, scan_type: str) -> dict[str, Any]:
    return {
        "eventId": str(uuid.uuid4()),
        "eventType": "ScannerJobRequested",
        "eventVersion": 1,
        "occurredAt": datetime.now(timezone.utc).isoformat(),
        "jobId": str(job_id),
        "scanId": str(scan_id),
        "scanType": scan_type,
    }


def enqueue_scan(
    connection: Any,
    project_id: str | uuid.UUID,
    scan_type: str,
    target: str,
    target_snapshot: dict[str, Any],
    idempotency_key: str | None = None,
    source_profile_id: str | uuid.UUID | None = None,
) -> uuid.UUID:
    """Atomically create the scan, durable job, and first outbox event."""

    project_uuid = uuid.UUID(str(project_id))
    request_hash = hashlib.sha256(
        _canonical({"projectId": str(project_uuid), "scanType": scan_type, "target": target})
    ).hexdigest()
    scan_id, job_id, correlation_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    if idempotency_key:
        inserted = connection.execute(
            "insert into scan_requests(id,project_id,target_type,target,status,idempotency_key,request_hash,correlation_id,source_profile_id) "
            "values(%s,%s,%s,%s,'QUEUED',%s,%s,%s,%s) "
            "on conflict(project_id,idempotency_key) where idempotency_key is not null do nothing returning id",
            (scan_id, project_uuid, scan_type, target, idempotency_key, request_hash, str(correlation_id), source_profile_id),
        ).fetchone()
        if not inserted:
            existing = connection.execute(
                "select id,request_hash from scan_requests where project_id=%s and idempotency_key=%s",
                (project_uuid, idempotency_key),
            ).fetchone()
            if not existing or existing[1] != request_hash:
                raise HTTPException(409, "Idempotency-Key was already used for a different scan request")
            return existing[0]
    else:
        connection.execute(
            "insert into scan_requests(id,project_id,target_type,target,status,request_hash,correlation_id,source_profile_id) "
            "values(%s,%s,%s,%s,'QUEUED',%s,%s,%s)",
            (scan_id, project_uuid, scan_type, target, request_hash, str(correlation_id), source_profile_id),
        )
    connection.execute(
        "insert into scan_jobs(id,scan_id,job_type,target_snapshot,max_attempts,hard_deadline_at,next_attempt_at) "
        "values(%s,%s,%s,%s::jsonb,3,now()+(%s * interval '1 second'),now()+(%s * interval '1 second'))",
        (job_id, scan_id, scan_type, json.dumps(target_snapshot), HARD_DEADLINE_SECONDS, DISPATCH_RETRY_SECONDS),
    )
    routing_key = "scanner.sast.v1" if scan_type == "SAST" else "scanner.dast.v1"
    payload = _job_payload(job_id, scan_id, scan_type)
    payload["correlationId"] = str(correlation_id)
    _insert_outbox(
        connection,
        aggregate_id=job_id,
        event_type="ScannerJobRequested",
        routing_key=routing_key,
        payload=payload,
        deduplication_key=f"scan-job:{job_id}:dispatch:1",
    )
    scan_transitions.add(1, {"status": "QUEUED"})
    return scan_id


def request_cancel(project_id: str, scan_id: str) -> str:
    """Request cancellation, finalizing jobs that have not been claimed."""

    try:
        scan_uuid = uuid.UUID(scan_id)
    except ValueError as exc:
        raise HTTPException(404, "scan not found") from exc
    with db() as connection:
        row = connection.execute(
            "select s.status,j.id,j.state from scan_requests s join scan_jobs j on j.scan_id=s.id "
            "where s.id=%s and s.project_id=%s for update of s,j",
            (scan_uuid, project_id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "scan not found")
        status, job_id, state = row
        if status in {"SUCCEEDED", "INCOMPLETE", "FAILED", "CANCELLED"}:
            return status
        if status == "PROCESSING_RESULTS":
            return status
        if state in {"QUEUED", "RETRY_WAIT"}:
            connection.execute(
                "update scan_jobs set state='CANCELLED',cancel_requested_at=coalesce(cancel_requested_at,now()),updated_at=now() where id=%s",
                (job_id,),
            )
            connection.execute(
                "update scan_requests set status='CANCELLED',completed_at=now() where id=%s",
                (scan_uuid,),
            )
            return "CANCELLED"
        connection.execute(
            "update scan_jobs set state='CANCELLATION_REQUESTED',cancel_requested_at=coalesce(cancel_requested_at,now()),updated_at=now() where id=%s",
            (job_id,),
        )
        connection.execute(
            "update scan_requests set status='CANCELLATION_REQUESTED' where id=%s",
            (scan_uuid,),
        )
        return "CANCELLATION_REQUESTED"


def claim_job(job_id: str, worker_id: str, scan_type: str) -> dict[str, Any]:
    """Claim one queued job and issue a monotonically increasing fencing token."""

    scan_type_label = scan_type if scan_type in {"SAST", "DAST"} else "OTHER"
    try:
        claim = _claim_job(job_id, worker_id, scan_type)
    except HTTPException as exc:
        scan_claims.add(1, {"scan_type": scan_type_label, "outcome": f"rejected_{exc.status_code}"})
        raise
    scan_claims.add(1, {"scan_type": scan_type_label, "outcome": "claimed"})
    scan_transitions.add(1, {"status": "RUNNING"})
    return claim


def _claim_job(job_id: str, worker_id: str, scan_type: str) -> dict[str, Any]:
    with db() as connection:
        job = connection.execute(
            "select j.id,j.scan_id,j.job_type,j.target_snapshot,j.attempt_count,j.max_attempts,"
            "j.fencing_counter,j.hard_deadline_at,j.state,s.status "
            "from scan_jobs j join scan_requests s on s.id=j.scan_id where j.id=%s for update of j,s",
            (job_id,),
        ).fetchone()
        if not job:
            raise HTTPException(404, "scan job not found")
        (job_uuid, scan_id, actual_type, snapshot, attempts, max_attempts,
         fence, deadline, state, scan_status) = job
        if actual_type != scan_type:
            raise HTTPException(403, "worker type does not match scanner job")
        if deadline and deadline <= datetime.now(timezone.utc):
            raise HTTPException(409, "scan hard deadline has expired")
        if state == "CANCELLATION_REQUESTED" or scan_status == "CANCELLATION_REQUESTED":
            raise HTTPException(409, "scan cancellation was requested")
        if state not in {"QUEUED", "RETRY_WAIT"} or attempts >= max_attempts:
            raise HTTPException(409, "scan job is not available to claim")
        attempt_number = attempts + 1
        fencing_token = fence + 1
        attempt_id = uuid.uuid4()
        connection.execute(
            "insert into scan_attempts(id,job_id,attempt_number,worker_id,fencing_token,state,"
            "lease_expires_at,started_at,last_heartbeat_at) "
            "values(%s,%s,%s,%s,%s,'RUNNING',now()+(%s * interval '1 second'),now(),now())",
            (attempt_id, job_uuid, attempt_number, worker_id[:160], fencing_token, LEASE_SECONDS),
        )
        connection.execute(
            "update scan_jobs set state='RUNNING',attempt_count=%s,current_attempt_id=%s,"
            "fencing_counter=%s,next_attempt_at=null,updated_at=now() where id=%s",
            (attempt_number, attempt_id, fencing_token, job_uuid),
        )
        connection.execute(
            "update scan_requests set status='RUNNING',started_at=coalesce(started_at,now()) where id=%s",
            (scan_id,),
        )
        return {
            "jobId": str(job_uuid),
            "scanId": str(scan_id),
            "scanType": actual_type,
            "attemptId": str(attempt_id),
            "attemptNumber": attempt_number,
            "fencingToken": fencing_token,
            "targetSnapshot": snapshot,
            "hardDeadlineAt": deadline.isoformat() if deadline else None,
            "leaseSeconds": LEASE_SECONDS,
        }


def heartbeat(job_id: str, attempt_id: str, fencing_token: int) -> dict[str, Any]:
    """Renew the current attempt lease and return the durable cancellation flag."""

    with db() as connection:
        row = connection.execute(
            "select j.state,j.current_attempt_id,j.fencing_counter,j.cancel_requested_at,j.hard_deadline_at,"
            "a.state,a.lease_expires_at from scan_jobs j join scan_attempts a on a.job_id=j.id "
            "where j.id=%s and a.id=%s for update of j,a",
            (job_id, attempt_id),
        ).fetchone()
        if not row:
            return {"active": False, "cancellationRequested": True}
        job_state, current_attempt, current_fence, cancel_at, hard_deadline, attempt_state, lease_expiry = row
        if current_attempt != uuid.UUID(attempt_id) or current_fence != fencing_token:
            return {"active": False, "cancellationRequested": True}
        now = datetime.now(timezone.utc)
        if attempt_state != "RUNNING" or lease_expiry <= now:
            return {"active": False, "cancellationRequested": True}
        deadline_exceeded = hard_deadline is not None and hard_deadline <= now
        cancel = cancel_at is not None or job_state == "CANCELLATION_REQUESTED"
        if not cancel and not deadline_exceeded:
            connection.execute(
                "update scan_attempts set lease_expires_at=now()+(%s * interval '1 second'),last_heartbeat_at=now() where id=%s",
                (LEASE_SECONDS, attempt_id),
            )
        return {
            "active": True,
            "cancellationRequested": cancel or deadline_exceeded,
            "deadlineExceeded": deadline_exceeded,
        }


def _normalized_host(value: str | None) -> str | None:
    if not value or any(character.isspace() for character in value):
        return None
    host = value.rstrip(".").lower()
    if not host or "%" in host:
        return None
    try:
        return ipaddress.ip_address(host).compressed
    except ValueError:
        try:
            ascii_host = host.encode("idna").decode("ascii")
        except UnicodeError:
            return None
        labels = ascii_host.split(".")
        if len(ascii_host) > 253 or any(
            not label or len(label) > 63 or label.startswith("-") or label.endswith("-")
            or not all(character.isalnum() or character == "-" for character in label)
            for label in labels
        ):
            return None
        return ascii_host


def authorize_egress(job_id: str, attempt_id: str, fencing_token: int, hostname: str, port: int) -> None:
    """Allow only the active attempt's configured GitHub or DAST origin."""

    requested_host = _normalized_host(hostname)
    if not requested_host or port != 443:
        raise HTTPException(403, "scanner egress destination is not authorized")

    with db() as connection:
        row = connection.execute(
            "select j.job_type,j.target_snapshot,j.state,j.current_attempt_id,j.fencing_counter,"
            "j.cancel_requested_at,j.hard_deadline_at,a.state,a.lease_expires_at "
            "from scan_jobs j join scan_attempts a on a.job_id=j.id "
            "where j.id=%s and a.id=%s",
            (job_id, attempt_id),
        ).fetchone()
    if not row:
        raise HTTPException(403, "scanner attempt is no longer active")

    (job_type, snapshot, job_state, current_attempt, current_fence, cancel_at,
     hard_deadline, attempt_state, lease_expiry) = row
    now = datetime.now(timezone.utc)
    if isinstance(snapshot, str):
        try:
            snapshot = json.loads(snapshot)
        except json.JSONDecodeError:
            snapshot = {}
    active = (
        job_state == "RUNNING"
        and attempt_state == "RUNNING"
        and str(current_attempt) == attempt_id
        and current_fence == fencing_token
        and cancel_at is None
        and lease_expiry is not None
        and lease_expiry > now
        and hard_deadline is not None
        and hard_deadline > now
    )
    if not active or not isinstance(snapshot, dict):
        raise HTTPException(403, "scanner attempt is no longer active")

    if job_type == "SAST":
        source = urlparse(str(snapshot.get("repoUrl") or ""))
        configured_host = _normalized_host(source.hostname)
        allowed = (
            source.scheme == "https"
            and source.port in (None, 443)
            and source.username is None
            and source.password is None
            and source.path.endswith(".git")
            and configured_host in {"github.com", "www.github.com"}
            and requested_host in {"github.com", "www.github.com"}
        )
    elif job_type == "DAST":
        target = urlparse(str(snapshot.get("target") or ""))
        configured_host = _normalized_host(target.hostname)
        allowed = (
            target.scheme == "https"
            and target.port in (None, 443)
            and target.username is None
            and target.password is None
            and configured_host is not None
            and requested_host == configured_host
        )
    else:
        allowed = False
    if not allowed:
        raise HTTPException(403, "scanner egress destination is not authorized")


def accept_result(
    job_id: str,
    attempt_id: str,
    fencing_token: int,
    outcome: str,
    normalized_result: dict[str, Any],
    raw_report: dict[str, Any],
    failure_code: str | None = None,
) -> dict[str, Any]:
    """Persist raw evidence and accept it only for the current live fencing token."""

    if outcome not in {"SUCCEEDED", "INCOMPLETE", "FAILED", "CANCELLED"}:
        raise HTTPException(422, "invalid scanner outcome")
    if normalized_result.get("outcome") != outcome:
        raise HTTPException(422, "normalized result outcome does not match submission outcome")
    findings = normalized_result.get("findings")
    if not isinstance(findings, list) or len(findings) > 10000:
        raise HTTPException(422, "normalized result findings must be an array of at most 10000 items")
    if any(not isinstance(item, dict) for item in findings):
        raise HTTPException(422, "normalized result findings must contain objects")
    scanner_name = normalized_result.get("scanner")
    if not isinstance(scanner_name, str) or not scanner_name.strip():
        raise HTTPException(422, "normalized result scanner name is required")
    report_bytes = _canonical(raw_report)
    if len(report_bytes) > MAX_RAW_REPORT_BYTES:
        raise HTTPException(413, f"raw scanner report exceeds {MAX_RAW_REPORT_BYTES} bytes")
    normalized_bytes = _canonical(normalized_result)
    if len(normalized_bytes) > MAX_NORMALIZED_RESULT_BYTES:
        raise HTTPException(413, f"normalized scanner result exceeds {MAX_NORMALIZED_RESULT_BYTES} bytes")
    digest = hashlib.sha256(report_bytes).hexdigest()

    with db() as connection:
        existing = connection.execute(
            "select acceptance_status from scan_attempt_results where attempt_id=%s",
            (attempt_id,),
        ).fetchone()
        if existing:
            return {"accepted": existing[0] == "ACCEPTED", "acceptanceStatus": existing[0], "duplicate": True}

        row = connection.execute(
            "select j.id,j.scan_id,j.state,j.current_attempt_id,j.fencing_counter,j.attempt_count,"
            "j.max_attempts,j.hard_deadline_at,j.cancel_requested_at,s.project_id,a.state,a.lease_expires_at "
            "from scan_jobs j join scan_requests s on s.id=j.scan_id join scan_attempts a on a.job_id=j.id "
            "where j.id=%s and a.id=%s for update of j,s,a",
            (job_id, attempt_id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "scan attempt not found")
        existing = connection.execute(
            "select acceptance_status from scan_attempt_results where attempt_id=%s",
            (attempt_id,),
        ).fetchone()
        if existing:
            return {"accepted": existing[0] == "ACCEPTED", "acceptanceStatus": existing[0], "duplicate": True}
        (job_uuid, scan_id, job_state, current_attempt, current_fence, attempts,
         max_attempts, hard_deadline, cancel_at, project_id, attempt_state, lease_expiry) = row
        current = (
            current_attempt == uuid.UUID(attempt_id)
            and current_fence == fencing_token
            and attempt_state == "RUNNING"
            and lease_expiry > datetime.now(timezone.utc)
            and (not hard_deadline or hard_deadline > datetime.now(timezone.utc))
        )
        cancelled = cancel_at is not None or job_state == "CANCELLATION_REQUESTED"
        acceptance = "ACCEPTED" if current and not cancelled else (
            "CANCELLED_NON_AUTHORITATIVE" if current and cancelled else "LATE_SUPERSEDED"
        )
        connection.execute(
            "insert into scan_attempt_results(attempt_id,outcome,acceptance_status,raw_report_json,"
            "normalized_result_json,sha256,size_bytes,media_type,format_version,failure_code) "
            "values(%s,%s,%s,%s::jsonb,%s::jsonb,%s,%s,'application/json','v1',%s)",
            (
                attempt_id,
                outcome,
                acceptance,
                report_bytes.decode("utf-8"),
                normalized_bytes.decode("utf-8"),
                digest,
                len(report_bytes),
                failure_code,
            ),
        )
        if acceptance != "ACCEPTED":
            if cancelled and current:
                connection.execute(
                    "update scan_attempts set state='CANCELLED',finished_at=now(),late_result_received_at=now() where id=%s",
                    (attempt_id,),
                )
            else:
                connection.execute(
                    "update scan_attempts set late_result_received_at=now() where id=%s",
                    (attempt_id,),
                )
            if cancelled and current:
                connection.execute(
                    "update scan_jobs set state='CANCELLED',updated_at=now() where id=%s",
                    (job_uuid,),
                )
                connection.execute(
                    "update scan_requests set status='CANCELLED',completed_at=now() where id=%s",
                    (scan_id,),
                )
                scan_transitions.add(1, {"status": "CANCELLED"})
            return {"accepted": False, "acceptanceStatus": acceptance, "duplicate": False}

        connection.execute(
            "update scan_attempts set state=%s,finished_at=now(),parser_version=%s,failure_code=%s,failure_reason=%s where id=%s",
            (outcome, str(normalized_result.get("parserVersion", "v1"))[:80], failure_code,
             str(normalized_result.get("error", ""))[:1000] or None, attempt_id),
        )
        if outcome in {"SUCCEEDED", "INCOMPLETE"}:
            connection.execute(
                "update scan_jobs set state='PROCESSING_RESULTS',updated_at=now() where id=%s",
                (job_uuid,),
            )
            connection.execute(
                "update scan_requests set status='PROCESSING_RESULTS' where id=%s",
                (scan_id,),
            )
            event_id = uuid.uuid4()
            event = {
                "eventId": str(event_id),
                "eventType": "FindingsIngestRequested",
                "eventVersion": 1,
                "occurredAt": datetime.now(timezone.utc).isoformat(),
                "projectId": str(project_id),
                "scanId": str(scan_id),
                "jobId": str(job_uuid),
                "attemptId": attempt_id,
                "outcome": outcome,
            }
            _insert_outbox(
                connection,
                aggregate_id=scan_id,
                event_type="FindingsIngestRequested",
                routing_key="events.findings-ingest.v1",
                payload=event,
                deduplication_key=f"findings-ingest:{attempt_id}",
            )
            scan_transitions.add(1, {"status": "PROCESSING_RESULTS"})
            return {"accepted": True, "acceptanceStatus": acceptance, "duplicate": False}

        if outcome == "FAILED" and attempts < max_attempts and (not hard_deadline or hard_deadline > datetime.now(timezone.utc)):
            delay = min(300, 30 * (2 ** max(0, attempts - 1))) + random.randint(0, 15)
            connection.execute(
                "update scan_jobs set state='RETRY_WAIT',next_attempt_at=now()+(%s * interval '1 second'),updated_at=now() where id=%s",
                (delay, job_uuid),
            )
            connection.execute("update scan_requests set status='RETRY_WAIT' where id=%s", (scan_id,))
            scan_transitions.add(1, {"status": "RETRY_WAIT"})
            return {"accepted": True, "acceptanceStatus": acceptance, "duplicate": False, "retry": True}

        terminal = "CANCELLED" if outcome == "CANCELLED" else "FAILED"
        connection.execute("update scan_jobs set state=%s,updated_at=now() where id=%s", (terminal, job_uuid))
        connection.execute(
            "update scan_requests set status=%s,completed_at=now(),failure_reason=%s where id=%s",
            (terminal, str(normalized_result.get("error") or failure_code or "scanner failed")[:1000], scan_id),
        )
        if terminal == "FAILED":
            connection.execute(
                "insert into notifications(project_id,user_id,kind,title,body,link) "
                "select m.project_id,m.user_id,'SCAN_FAILED','Scan failed',%s,%s from project_members m "
                "left join notification_preferences p on p.project_id=m.project_id and p.user_id=m.user_id "
                "where m.project_id=%s and coalesce(p.in_app,true)=true and coalesce(p.scan_completed,true)=true",
                (str(normalized_result.get("error") or failure_code or "Scanner failed")[:500], f"/scans/{scan_id}", project_id),
            )
        scan_transitions.add(1, {"status": terminal})
        return {"accepted": True, "acceptanceStatus": acceptance, "duplicate": False}


def mark_findings_ingested(event: dict[str, Any]) -> bool:
    """Finalize a successful scan after the Findings consumer commits its event."""

    if event.get("eventType") != "FindingsIngested" or event.get("eventVersion") != 1:
        raise ValueError("unsupported FindingsIngested event")
    event_id = uuid.UUID(str(event["eventId"]))
    scan_id = uuid.UUID(str(event["scanId"]))
    project_id = uuid.UUID(str(event["projectId"]))
    attempt_id = uuid.UUID(str(event["attemptId"]))
    outcome = str(event["outcome"])
    if outcome not in {"SUCCEEDED", "INCOMPLETE"}:
        raise ValueError("unsupported FindingsIngested outcome")
    finding_count = event.get("findingCount")
    if not isinstance(finding_count, int) or isinstance(finding_count, bool) or not 0 <= finding_count <= 10000:
        raise ValueError("invalid FindingsIngested findingCount")
    payload_digest = hashlib.sha256(_canonical(event)).hexdigest()
    with db() as connection:
        previous = connection.execute(
            "select payload_sha256 from inbox_events where event_id=%s and consumer_name='scans-findings-ingested-v1'",
            (event_id,),
        ).fetchone()
        if previous:
            if previous[0] and previous[0].strip() != payload_digest:
                raise ValueError("event ID was reused with a different payload")
            return False

        result = connection.execute(
            "select s.status,j.state,r.outcome,r.acceptance_status "
            "from scan_requests s join scan_jobs j on j.scan_id=s.id "
            "join scan_attempts a on a.id=j.current_attempt_id "
            "join scan_attempt_results r on r.attempt_id=a.id "
            "where s.id=%s and s.project_id=%s and a.id=%s for update of s,j",
            (scan_id, project_id, attempt_id),
        ).fetchone()
        if not result:
            raise ValueError("FindingsIngested event does not match a scan attempt")
        scan_status, job_state, result_outcome, acceptance = result
        if (scan_status, job_state, result_outcome, acceptance) != (
            "PROCESSING_RESULTS", "PROCESSING_RESULTS", outcome, "ACCEPTED"
        ):
            raise ValueError("FindingsIngested event does not match the pending accepted result")

        inserted = connection.execute(
            "insert into inbox_events(event_id,consumer_name,payload_sha256) values(%s,'scans-findings-ingested-v1',%s) "
            "on conflict do nothing returning event_id",
            (event_id, payload_digest),
        ).fetchone()
        if not inserted:
            return False
        status = "INCOMPLETE" if outcome == "INCOMPLETE" else "SUCCEEDED"
        updated = connection.execute(
            "update scan_requests set status=%s,completed_at=now(),failure_reason=%s "
            "where id=%s and project_id=%s and status='PROCESSING_RESULTS'",
            (
                status,
                "Scanner reported errors; some files were not analyzed." if status == "INCOMPLETE" else None,
                scan_id,
                project_id,
            ),
        ).rowcount
        job_updated = connection.execute(
            "update scan_jobs set state=%s,updated_at=now() where scan_id=%s and state='PROCESSING_RESULTS'",
            (status, scan_id),
        ).rowcount
        if updated != 1 or job_updated != 1:
            raise ValueError("scan state changed before FindingsIngested was finalized")
        connection.execute(
            "insert into notifications(project_id,user_id,kind,title,body,link) "
            "select m.project_id,m.user_id,'SCAN_COMPLETED',%s,%s,%s from project_members m "
            "left join notification_preferences p on p.project_id=m.project_id and p.user_id=m.user_id "
            "where m.project_id=%s and coalesce(p.in_app,true)=true and coalesce(p.scan_completed,true)=true",
            (f"Scanner scan {status.lower()}", f"Scanner returned {finding_count} finding(s).", f"/scans/{scan_id}", project_id),
        )
    scan_transitions.add(1, {"status": status})
    return bool(updated)


def recover_expired_attempts(limit: int = 100) -> int:
    """Expire abandoned leases, schedule bounded retries, and finalize cancellations."""

    recovered = 0
    with db() as connection:
        overdue = connection.execute(
            "select j.id,j.scan_id,s.project_id from scan_jobs j join scan_requests s on s.id=j.scan_id "
            "where j.state in ('QUEUED','RETRY_WAIT') and j.hard_deadline_at<=now() "
            "order by j.hard_deadline_at limit %s for update of j,s skip locked",
            (limit,),
        ).fetchall()
        for job_id, scan_id, project_id in overdue:
            connection.execute("update scan_jobs set state='FAILED',updated_at=now() where id=%s", (job_id,))
            connection.execute(
                "update scan_requests set status='FAILED',completed_at=now(),failure_reason='scan hard deadline expired' where id=%s",
                (scan_id,),
            )
            connection.execute(
                "insert into notifications(project_id,user_id,kind,title,body,link) "
                "select m.project_id,m.user_id,'SCAN_FAILED','Scan failed','scan hard deadline expired',%s "
                "from project_members m left join notification_preferences p on p.project_id=m.project_id and p.user_id=m.user_id "
                "where m.project_id=%s and coalesce(p.in_app,true)=true and coalesce(p.scan_completed,true)=true",
                (f"/scans/{scan_id}", project_id),
            )
            scan_recoveries.add(1, {"reason": "QUEUED_DEADLINE_EXCEEDED"})
            scan_transitions.add(1, {"status": "FAILED"})
            recovered += 1

        rows = connection.execute(
            "select a.id,a.job_id,j.scan_id,j.state,j.attempt_count,j.max_attempts,"
            "j.hard_deadline_at,j.cancel_requested_at,s.project_id "
            "from scan_attempts a join scan_jobs j on j.id=a.job_id join scan_requests s on s.id=j.scan_id "
            "where a.state='RUNNING' "
            "and (a.lease_expires_at<=now() or j.hard_deadline_at<=now()) "
            "order by a.lease_expires_at limit %s for update of a,j,s skip locked",
            (limit,),
        ).fetchall()
        for (attempt_id, job_id, scan_id, job_state, attempts, max_attempts,
             deadline, cancel_at, project_id) in rows:
            hard_deadline_expired = deadline is not None and deadline <= datetime.now(timezone.utc)
            was_cancelled = cancel_at is not None or job_state == "CANCELLATION_REQUESTED"
            attempt_state = "CANCELLED" if was_cancelled else "TIMED_OUT"
            reason = (
                "cancellation requested before worker lease expired" if was_cancelled
                else "scan hard deadline expired" if hard_deadline_expired
                else "worker lease expired"
            )
            failure_code = (
                "CANCEL_REQUESTED_TIMEOUT" if was_cancelled
                else "HARD_DEADLINE_EXCEEDED" if hard_deadline_expired
                else "LEASE_EXPIRED"
            )
            connection.execute(
                "update scan_attempts set state=%s,finished_at=now(),failure_code=%s,failure_reason=%s where id=%s",
                (attempt_state, failure_code, reason, attempt_id),
            )
            scan_recoveries.add(1, {"reason": failure_code})
            if was_cancelled:
                connection.execute("update scan_jobs set state='CANCELLED',updated_at=now() where id=%s", (job_id,))
                connection.execute("update scan_requests set status='CANCELLED',completed_at=now() where id=%s", (scan_id,))
                scan_transitions.add(1, {"status": "CANCELLED"})
            elif attempts < max_attempts and (not deadline or deadline > datetime.now(timezone.utc)):
                delay = min(300, 30 * (2 ** max(0, attempts - 1))) + random.randint(0, 15)
                connection.execute(
                    "update scan_jobs set state='RETRY_WAIT',next_attempt_at=now()+(%s * interval '1 second'),updated_at=now() where id=%s",
                    (delay, job_id),
                )
                connection.execute("update scan_requests set status='RETRY_WAIT' where id=%s", (scan_id,))
                scan_transitions.add(1, {"status": "RETRY_WAIT"})
            else:
                connection.execute("update scan_jobs set state='FAILED',updated_at=now() where id=%s", (job_id,))
                connection.execute(
                    "update scan_requests set status='FAILED',completed_at=now(),failure_reason='worker lease expired after final attempt' where id=%s",
                    (scan_id,),
                )
                connection.execute(
                    "insert into notifications(project_id,user_id,kind,title,body,link) "
                    "select m.project_id,m.user_id,'SCAN_FAILED','Scan failed','worker lease expired after final attempt',%s "
                    "from project_members m left join notification_preferences p on p.project_id=m.project_id and p.user_id=m.user_id "
                    "where m.project_id=%s and coalesce(p.in_app,true)=true and coalesce(p.scan_completed,true)=true",
                    (f"/scans/{scan_id}", project_id),
                )
                scan_transitions.add(1, {"status": "FAILED"})
            recovered += 1

        unprocessed_events = connection.execute(
            "select o.id,o.event_type from outbox_events o "
            "where o.status='PUBLISHED' and o.event_type in ('FindingsIngestRequested','FindingsIngested') "
            "and o.published_at<=now()-(%s * interval '1 second') "
            "and o.payload->>'eventId' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' "
            "and not exists (select 1 from inbox_events i "
            "where i.event_id=(o.payload->>'eventId')::uuid "
            "and i.consumer_name=case when o.event_type='FindingsIngestRequested' "
            "then 'findings-ingest-v1' else 'scans-findings-ingested-v1' end) "
            "order by o.published_at limit %s for update of o skip locked",
            (EVENT_REDRIVE_SECONDS, limit),
        ).fetchall()
        for event_id, _event_type in unprocessed_events:
            connection.execute(
                "update outbox_events set status='PENDING',published_at=null,available_at=now(),last_error=null "
                "where id=%s and status='PUBLISHED'",
                (event_id,),
            )
            scan_recoveries.add(1, {"reason": "EVENT_REDRIVE"})
            recovered += 1

        due = connection.execute(
            "select j.id,j.scan_id,j.job_type,s.correlation_id from scan_jobs j join scan_requests s on s.id=j.scan_id "
            "where j.state in ('QUEUED','RETRY_WAIT') and j.next_attempt_at<=now() "
            "and j.attempt_count<j.max_attempts and (j.hard_deadline_at is null or j.hard_deadline_at>now()) "
            "order by coalesce(j.next_attempt_at,j.created_at) limit %s for update of j skip locked",
            (limit,),
        ).fetchall()
        for job_id, scan_id, scan_type, correlation_id in due:
            routing_key = "scanner.sast.v1" if scan_type == "SAST" else "scanner.dast.v1"
            payload = _job_payload(job_id, scan_id, scan_type)
            payload["correlationId"] = correlation_id
            dispatch_number = int(connection.execute(
                "select count(*) from outbox_events where aggregate_id=%s and event_type='ScannerJobRequested'",
                (job_id,),
            ).fetchone()[0]) + 1
            _insert_outbox(
                connection,
                aggregate_id=job_id,
                event_type="ScannerJobRequested",
                routing_key=routing_key,
                payload=payload,
                deduplication_key=f"scan-job:{job_id}:dispatch:{dispatch_number}",
            )
            connection.execute(
                "update scan_jobs set state='QUEUED',next_attempt_at=now()+(%s * interval '1 second'),updated_at=now() where id=%s",
                (DISPATCH_RETRY_SECONDS, job_id),
            )
            connection.execute("update scan_requests set status='QUEUED' where id=%s", (scan_id,))
            scan_recoveries.add(1, {"reason": "DISPATCH_RETRY"})
            scan_transitions.add(1, {"status": "QUEUED"})
            recovered += 1
    return recovered


def scan_attempts(project_id: str, scan_id: str) -> list[dict[str, Any]]:
    """Return attempt lifecycle metadata without exposing stored raw evidence."""

    with db() as connection:
        rows = connection.execute(
            "select a.id,a.attempt_number,a.worker_id,a.fencing_token,a.state,a.lease_expires_at,"
            "a.started_at,a.last_heartbeat_at,a.finished_at,a.failure_code,a.failure_reason,"
            "r.outcome,r.acceptance_status,r.sha256,r.size_bytes,r.received_at "
            "from scan_attempts a join scan_jobs j on j.id=a.job_id join scan_requests s on s.id=j.scan_id "
            "left join scan_attempt_results r on r.attempt_id=a.id where s.id=%s and s.project_id=%s "
            "order by a.attempt_number",
            (scan_id, project_id),
        ).fetchall()
    return [
        {
            "id": row[0], "attemptNumber": row[1], "workerId": row[2], "fencingToken": row[3],
            "status": row[4], "leaseExpiresAt": row[5], "startedAt": row[6],
            "lastHeartbeatAt": row[7], "finishedAt": row[8], "failureCode": row[9],
            "failureReason": row[10], "outcome": row[11], "acceptanceStatus": row[12],
            "rawReportSha256": row[13].strip() if row[13] else None,
            "rawReportSizeBytes": row[14], "resultReceivedAt": row[15],
        }
        for row in rows
    ]

