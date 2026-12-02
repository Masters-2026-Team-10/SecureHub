"""RabbitMQ topology and connection helpers shared by service roles."""

from __future__ import annotations

import json
import logging
import os
from typing import Any

import pika

EXCHANGE = "securehub.scanner"
DEAD_LETTER_EXCHANGE = "securehub.scanner.dlx"
QUEUES = {
    "scanner.sast.v1": "securehub.scanner.sast",
    "scanner.dast.v1": "securehub.scanner.dast",
    "events.findings-ingest.v1": "securehub.findings.ingest",
    "events.findings-ingested.v1": "securehub.scans.findings-ingested",
}


def open_connection() -> pika.BlockingConnection:
    """Open a bounded, heartbeat-enabled connection to the configured broker."""

    url = os.getenv("RABBITMQ_URL")
    if not url:
        raise RuntimeError("RABBITMQ_URL is required")
    # Log sanitized URL (hide password)
    sanitized = url
    if "@" in url and "://" in url:
        try:
            prefix, rest = url.split("://", 1)
            if "@" in rest:
                creds, host = rest.split("@", 1)
                if ":" in creds:
                    user, _ = creds.split(":", 1)
                    sanitized = f"{prefix}://{user}:****@{host}"
        except Exception:
            pass
    logger = logging.getLogger(__name__)
    logger.debug("opening RabbitMQ connection", extra={"url": sanitized})
    try:
        parameters = pika.URLParameters(url)
    except Exception as exc:
        logger.error("failed to parse RABBITMQ_URL", extra={"url": sanitized, "error": str(exc)})
        raise
    parameters.heartbeat = int(os.getenv("RABBITMQ_HEARTBEAT_SECONDS", "30"))
    parameters.blocked_connection_timeout = 30
    parameters.connection_attempts = 5
    parameters.retry_delay = 2
    return pika.BlockingConnection(parameters)


def declare_topology(channel: pika.adapters.blocking_connection.BlockingChannel) -> None:
    """Declare durable exchanges, quorum queues, bindings, and dead-letter queues."""

    channel.exchange_declare(exchange=EXCHANGE, exchange_type="direct", durable=True)
    channel.exchange_declare(
        exchange=DEAD_LETTER_EXCHANGE, exchange_type="direct", durable=True
    )
    for routing_key, queue_name in QUEUES.items():
        channel.queue_declare(
            queue=queue_name,
            durable=True,
            arguments={
                "x-queue-type": "quorum",
                "x-delivery-limit": 5,
                "x-dead-letter-exchange": DEAD_LETTER_EXCHANGE,
                "x-dead-letter-routing-key": queue_name + ".dead",
            },
        )
        channel.queue_bind(queue=queue_name, exchange=EXCHANGE, routing_key=routing_key)
        dead_queue = queue_name + ".dead"
        channel.queue_declare(queue=dead_queue, durable=True)
        channel.queue_bind(
            queue=dead_queue,
            exchange=DEAD_LETTER_EXCHANGE,
            routing_key=dead_queue,
        )


def publish_confirmed(
    channel: pika.adapters.blocking_connection.BlockingChannel,
    routing_key: str,
    message: dict[str, Any],
    headers: dict[str, str] | None = None,
) -> None:
    """Publish one persistent event and require a broker publisher confirm.

    ``headers`` carries trace propagation fields (``traceparent``,
    ``x-correlation-id``) so consumers continue the producer's trace.
    """

    channel.basic_publish(
        exchange=EXCHANGE,
        routing_key=routing_key,
        body=json.dumps(message, separators=(",", ":"), default=str).encode("utf-8"),
        properties=pika.BasicProperties(
            content_type="application/json",
            delivery_mode=2,
            message_id=str(message.get("eventId") or message.get("jobId") or ""),
            type=message.get("eventType", "ScannerJobRequested"),
            headers=headers or None,
        ),
        mandatory=True,
    )

