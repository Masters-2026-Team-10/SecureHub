"""Small RabbitMQ adapter for scanner-only images."""

from __future__ import annotations

import os

import pika


def open_connection() -> pika.BlockingConnection:
    url = os.getenv("RABBITMQ_URL")
    if not url:
        raise RuntimeError("RABBITMQ_URL is required")
    parameters = pika.URLParameters(url)
    parameters.heartbeat = 30
    parameters.blocked_connection_timeout = 30
    parameters.connection_attempts = 5
    parameters.retry_delay = 2
    return pika.BlockingConnection(parameters)


def declare_topology(channel) -> None:
    channel.exchange_declare(exchange="securehub.scanner", exchange_type="direct", durable=True)
    channel.exchange_declare(exchange="securehub.scanner.dlx", exchange_type="direct", durable=True)
    for routing_key, queue_name in (
        ("scanner.sast.v1", "securehub.scanner.sast"),
        ("scanner.dast.v1", "securehub.scanner.dast"),
        ("events.findings-ingest.v1", "securehub.findings.ingest"),
        ("events.findings-ingested.v1", "securehub.scans.findings-ingested"),
    ):
        channel.queue_declare(
            queue=queue_name,
            durable=True,
            arguments={
                "x-queue-type": "quorum",
                "x-delivery-limit": 5,
                "x-dead-letter-exchange": "securehub.scanner.dlx",
                "x-dead-letter-routing-key": queue_name + ".dead",
            },
        )
        channel.queue_bind(queue=queue_name, exchange="securehub.scanner", routing_key=routing_key)
        dead_queue = queue_name + ".dead"
        channel.queue_declare(queue=dead_queue, durable=True)
        channel.queue_bind(queue=dead_queue, exchange="securehub.scanner.dlx", routing_key=dead_queue)

