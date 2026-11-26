"""Consume FindingsIngested events and finalize scan state idempotently."""

from __future__ import annotations

import json
import logging
import time
import uuid

from backend.domains.scans.orchestration import mark_findings_ingested
from backend.domains.scans.scans_service import _trigger_ai_analysis
from backend.shared.securehub.messaging import declare_topology, open_connection
from backend.shared.securehub.telemetry import consumer_span, events_consumed

logger = logging.getLogger(__name__)


def run() -> None:
    """Consume result-completion events only after their DB transaction commits."""

    while True:
        try:
            connection = open_connection()
            channel = connection.channel()
            declare_topology(channel)
            channel.basic_qos(prefetch_count=1)

            def on_message(ch, method, properties, body):
                attributes = {"event_type": "FindingsIngested"}
                with consumer_span("process FindingsIngested", properties.headers) as span:
                    try:
                        event = json.loads(body)
                        span.set_attribute("securehub.scan_id", str(event.get("scanId", "")))
                        finalized = mark_findings_ingested(event)
                        if finalized:
                            _trigger_ai_analysis(
                                str(event["projectId"]),
                                uuid.UUID(str(event["scanId"])),
                                int(event.get("findingCount", 0)) > 0 and event.get("outcome") == "SUCCEEDED",
                            )
                        ch.basic_ack(method.delivery_tag)
                        events_consumed.add(1, {**attributes, "outcome": "processed"})
                    except Exception as exc:
                        logger.warning(
                            "FindingsIngested processing error", extra={"error_type": type(exc).__name__}
                        )
                        ch.basic_nack(method.delivery_tag, requeue=True)
                        events_consumed.add(1, {**attributes, "outcome": "requeued"})

            channel.basic_consume(
                queue="securehub.scans.findings-ingested", on_message_callback=on_message
            )
            channel.start_consuming()
        except Exception as exc:
            logger.warning("scan event consumer reconnecting", extra={"error_type": type(exc).__name__})
            time.sleep(3)


if __name__ == "__main__":
    run()

