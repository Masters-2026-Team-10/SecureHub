"""Idempotently ingest normalized scanner findings from RabbitMQ events."""

from __future__ import annotations

import hashlib
import json
import logging
import time
import traceback
import uuid
from datetime import datetime, timezone
from typing import Any

from backend.shared.securehub.database import connect
from backend.shared.securehub.messaging import declare_topology, open_connection
from backend.shared.securehub.telemetry import consumer_span, events_consumed, findings_ingested, trace_headers

logger = logging.getLogger(__name__)


def _canonical(value: Any) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def process_event(event: dict[str, Any]) -> None:
    """Commit inbox marker, findings, and completion outbox event atomically."""

    event_id = uuid.UUID(str(event["eventId"]))
    project_id = uuid.UUID(str(event["projectId"]))
    scan_id = uuid.UUID(str(event["scanId"]))
    attempt_id = uuid.UUID(str(event["attemptId"]))
    outcome = str(event["outcome"])
    if event.get("eventType") != "FindingsIngestRequested" or event.get("eventVersion") != 1:
        raise ValueError("unsupported findings ingestion event")
    if outcome not in {"SUCCEEDED", "INCOMPLETE"}:
        raise ValueError("unsupported findings ingestion outcome")
    payload_sha = hashlib.sha256(_canonical(event)).hexdigest()
    inserted_count = 0

    with connect() as connection:
        accepted_result = connection.execute(
            "select r.normalized_result_json,r.outcome,s.id,s.project_id "
            "from scan_attempt_results r "
            "join scan_attempts a on a.id=r.attempt_id "
            "join scan_jobs j on j.id=a.job_id "
            "join scan_requests s on s.id=j.scan_id "
            "where r.attempt_id=%s and r.acceptance_status='ACCEPTED'",
            (attempt_id,),
        ).fetchone()
        if not accepted_result:
            raise ValueError("accepted scan result was not found for FindingsIngestRequested")
        if accepted_result[2] != scan_id or accepted_result[3] != project_id or accepted_result[1] != outcome:
            raise ValueError("findings event does not match its accepted scan result")
        normalized = accepted_result[0] or {}
        if normalized.get("outcome") != outcome:
            raise ValueError("accepted normalized result has a mismatched outcome")
        findings = normalized.get("findings")
        if not isinstance(findings, list) or len(findings) > 10000:
            raise ValueError("normalized result contains an invalid findings list")
        if any(not isinstance(item, dict) for item in findings):
            raise ValueError("normalized result findings must contain objects")

        inbox = connection.execute(
            "insert into inbox_events(event_id,consumer_name,payload_sha256) "
            "values(%s,'findings-ingest-v1',%s) on conflict do nothing returning event_id",
            (event_id, payload_sha),
        ).fetchone()
        if not inbox:
            previous = connection.execute(
                "select payload_sha256 from inbox_events where event_id=%s and consumer_name='findings-ingest-v1'",
                (event_id,),
            ).fetchone()
            if previous and previous[0] and previous[0].strip() != payload_sha:
                raise ValueError("event ID was reused with a different payload")
            return

        scanner_value = normalized.get("scanner")
        if not isinstance(scanner_value, str) or not scanner_value.strip():
            raise ValueError("normalized result is missing its scanner name")
        scanner = scanner_value[:80]
        for item in findings:
            rule_id = str(item.get("ruleId") or "unknown")[:200]
            title = str(item.get("title") or "Untitled")[:500]
            severity = str(item.get("severity") or "INFO").upper()[:40]
            location = str(item.get("location") or "")[:1000] or None
            evidence = item.get("evidence") if isinstance(item.get("evidence"), dict) else {}
            fingerprint_data = {
                "scanner": scanner,
                "ruleId": rule_id,
                "location": location,
                "title": title,
            }
            fingerprint = hashlib.sha256(_canonical(fingerprint_data)).hexdigest()
            inserted = connection.execute(
                "insert into findings(project_id,scan_id,scanner,rule_id,title,severity,location,evidence,attempt_id,fingerprint) "
                "values(%s,%s,%s,%s,%s,%s,%s,%s::jsonb,%s,%s) on conflict do nothing returning id",
                (project_id, scan_id, scanner, rule_id, title, severity, location,
                 json.dumps(evidence), attempt_id, fingerprint),
            ).fetchone()
            inserted_count += 1 if inserted else 0

        completed_id = uuid.uuid4()
        completed = {
            "eventId": str(completed_id),
            "eventType": "FindingsIngested",
            "eventVersion": 1,
            "occurredAt": datetime.now(timezone.utc).isoformat(),
            "projectId": str(project_id),
            "scanId": str(scan_id),
            "attemptId": str(attempt_id),
            "outcome": outcome,
            "findingCount": inserted_count,
        }
        connection.execute(
            "insert into outbox_events(aggregate_type,aggregate_id,event_type,event_version,exchange_name,"
            "routing_key,payload,deduplication_key,trace_headers) values('scan',%s,'FindingsIngested',1,"
            "'securehub.scanner','events.findings-ingested.v1',%s::jsonb,%s,%s::jsonb) "
            "on conflict(deduplication_key) do nothing",
            (scan_id, json.dumps(completed), f"findings-ingested:{attempt_id}", json.dumps(trace_headers())),
        )
    findings_ingested.add(inserted_count, {"outcome": outcome})


def run() -> None:
    """Consume findings events with manual acknowledgements and bounded prefetch."""

    while True:
        try:
            connection = open_connection()
            channel = connection.channel()
            declare_topology(channel)
            channel.basic_qos(prefetch_count=1)

            def on_message(ch, method, properties, body):
                attributes = {"event_type": "FindingsIngestRequested"}
                with consumer_span("process FindingsIngestRequested", properties.headers) as span:
                    try:
                        event = json.loads(body)
                        span.set_attribute("securehub.scan_id", str(event.get("scanId", "")))
                        process_event(event)
                        ch.basic_ack(method.delivery_tag)
                        events_consumed.add(1, {**attributes, "outcome": "processed"})
                    except Exception as exc:
                        logger.warning(
                            "findings event processing error",
                            extra={
                                "error_type": type(exc).__name__,
                                "error_message": str(exc)[:500],
                                "traceback": traceback.format_exc()[:2000],
                            },
                        )
                        ch.basic_nack(method.delivery_tag, requeue=True)
                        events_consumed.add(1, {**attributes, "outcome": "requeued"})

            channel.basic_consume(queue="securehub.findings.ingest", on_message_callback=on_message)
            channel.start_consuming()
        except Exception as exc:
            logger.warning(
                "findings consumer reconnecting",
                extra={
                    "error_type": type(exc).__name__,
                    "error_message": str(exc)[:500],
                    "traceback": traceback.format_exc()[:2000],
                },
            )
            time.sleep(3)


if __name__ == "__main__":
    run()

