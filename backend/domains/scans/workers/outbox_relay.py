"""Publish committed outbox rows to RabbitMQ with publisher confirms."""

from __future__ import annotations

import logging
import time
import traceback
from typing import Iterable

from opentelemetry.metrics import CallbackOptions, Observation, get_meter

from backend.shared.securehub.database import connect
from backend.shared.securehub.messaging import declare_topology, open_connection, publish_confirmed
from backend.shared.securehub.telemetry import outbox_publishes, producer_span

logger = logging.getLogger(__name__)

_PENDING_BACKLOG_SQL = (
    "select count(*),coalesce(extract(epoch from now()-min(created_at)),0) "
    "from outbox_events where status='PENDING' and published_at is null"
)


def _pending_backlog() -> tuple[int, float] | None:
    try:
        with connect() as database:
            count, oldest_age = database.execute(_PENDING_BACKLOG_SQL).fetchone()
        return int(count), float(oldest_age)
    except Exception:
        return None


def _observe_backlog(_options: CallbackOptions) -> Iterable[Observation]:
    backlog = _pending_backlog()
    return [Observation(backlog[0])] if backlog else []


def _observe_oldest_age(_options: CallbackOptions) -> Iterable[Observation]:
    backlog = _pending_backlog()
    return [Observation(backlog[1])] if backlog else []


def _register_backlog_gauges() -> None:
    """Report pending outbox depth and age; the metric reader polls these each export."""

    meter = get_meter("securehub")
    meter.create_observable_gauge(
        "securehub.outbox.backlog",
        callbacks=[_observe_backlog],
        unit="{event}",
        description="Outbox events waiting to be published.",
    )
    meter.create_observable_gauge(
        "securehub.outbox.oldest_age",
        callbacks=[_observe_oldest_age],
        unit="s",
        description="Age of the oldest outbox event waiting to be published.",
    )


def run() -> None:
    """Continuously relay due rows; database locks allow multiple replicas."""

    _register_backlog_gauges()
    logger.info("outbox relay starting")
    while True:
        try:
            logger.info("connecting to RabbitMQ")
            connection = open_connection()
            logger.info("RabbitMQ connection established, declaring topology")
            channel = connection.channel()
            declare_topology(channel)
            channel.confirm_delivery()
            logger.info("topology declared, publisher confirms enabled")
            while connection.is_open:
                published = 0
                try:
                    with connect() as database:
                        rows = database.execute(
                            "select id,routing_key,payload,trace_headers from outbox_events where status='PENDING' "
                            "and published_at is null and available_at<=now() order by created_at "
                            "limit 50 for update skip locked"
                        ).fetchall()
                        if rows:
                            logger.info("found pending outbox events", extra={"count": len(rows)})
                        for event_id, routing_key, payload, stored_headers in rows:
                            try:
                                with producer_span(routing_key, stored_headers) as headers:
                                    publish_confirmed(channel, routing_key, payload, headers)
                                database.execute(
                                    "update outbox_events set status='PUBLISHED',published_at=now(),"
                                    "publish_attempts=publish_attempts+1,last_error=null where id=%s",
                                    (event_id,),
                                )
                                outbox_publishes.add(1, {"routing_key": routing_key, "outcome": "published"})
                                logger.info(
                                    "outbox event published",
                                    extra={"event_id": str(event_id), "routing_key": routing_key},
                                )
                                published += 1
                            except Exception as exc:
                                database.execute(
                                    "update outbox_events set publish_attempts=publish_attempts+1,last_error=%s,"
                                    "available_at=now()+(least(300,power(2,least(publish_attempts,8))) * interval '1 second') "
                                    "where id=%s",
                                    (type(exc).__name__[:200], event_id),
                                )
                                outbox_publishes.add(1, {"routing_key": routing_key, "outcome": "failed"})
                                logger.warning(
                                    "outbox publish failed; retry scheduled",
                                    extra={
                                        "event_id": str(event_id),
                                        "routing_key": routing_key,
                                        "error_type": type(exc).__name__,
                                        "error_message": str(exc)[:500],
                                        "traceback": traceback.format_exc()[:1000],
                                    },
                                )
                except Exception as exc:
                    logger.error(
                        "error in outbox relay main loop",
                        extra={
                            "error_type": type(exc).__name__,
                            "error_message": str(exc)[:500],
                            "traceback": traceback.format_exc()[:2000],
                        },
                    )
                    time.sleep(1)
                if not published:
                    logger.debug("no pending events, sleeping")
                    time.sleep(1)
        except Exception as exc:
            logger.error(
                "outbox relay reconnecting after error",
                extra={
                    "error_type": type(exc).__name__,
                    "error_message": str(exc)[:500],
                    "traceback": traceback.format_exc()[:2000],
                },
            )
            time.sleep(3)


if __name__ == "__main__":
    run()
