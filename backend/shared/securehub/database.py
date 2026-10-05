"""Database boundary used by domain services."""

from __future__ import annotations

import os
from collections.abc import Iterator
from contextlib import contextmanager

import psycopg


def connect() -> psycopg.Connection:
    """Open a PostgreSQL connection using the process environment."""

    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL is required")
    return psycopg.connect(database_url)


@contextmanager
def transaction() -> Iterator[psycopg.Connection]:
    """Yield a connection whose context commits or rolls back atomically."""

    with connect() as connection:
        yield connection
