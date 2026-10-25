"""Publish committed outbox rows to RabbitMQ with publisher confirms."""

from __future__ import annotations

import time

from backend.shared.securehub.database import connect
from backend.shared.securehub.messaging import declare_topology, open_connection, publish_confirmed


def run() -> None:
    """Continuously relay due rows; database locks allow multiple relay replicas."""

    while True:
        try:
            connection = open_connection()
            channel = connection.channel()
            declare_topology(channel)
            channel.confirm_delivery()
            while connection.is_open:
                published = 0
                with connect() as database:
                    rows = database.execute(
                        "select id,routing_key,payload from outbox_events where status='PENDING' "
                        "and published_at is null and available_at<=now() order by created_at "
                        "limit 50 for update skip locked"
                    ).fetchall()
                    for event_id, routing_key, payload in rows:
                        try:
                            publish_confirmed(channel, routing_key, payload)
                            database.execute(
                                "update outbox_events set status='PUBLISHED',published_at=now(),"
                                "publish_attempts=publish_attempts+1,last_error=null where id=%s",
                                (event_id,),
                            )
                            published += 1
                        except Exception as exc:
                            database.execute(
                                "update outbox_events set publish_attempts=publish_attempts+1,last_error=%s,"
                                "available_at=now()+(least(300,power(2,least(publish_attempts,8))) * interval '1 second') "
                                "where id=%s",
                                (type(exc).__name__[:200], event_id),
                            )
                if not published:
                    time.sleep(1)
        except Exception as exc:
            print(f"outbox relay reconnecting after error ({type(exc).__name__})", flush=True)
            time.sleep(3)


if __name__ == "__main__":
    run()

