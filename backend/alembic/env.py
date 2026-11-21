"""Alembic environment for SecureHub.

The connection URL comes from the `DATABASE_URL` environment variable, the same
source `backend.shared.securehub.database` uses. Migrations are raw SQL via
`op.execute()`; there is no SQLAlchemy MetaData or ORM here, so `target_metadata`
is left unset and autogenerate is intentionally unsupported.
"""

from __future__ import annotations

import os
from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool
from sqlalchemy.engine import make_url

# Alembic Config object, provides access to values in alembic.ini.
config = context.config

# Interpret the config file for Python logging, if present.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)


def _psycopg_url(database_url: str) -> str:
    """Return a SQLAlchemy URL that Alembic can open with the psycopg 3 driver.

    Alembic opens the engine through SQLAlchemy, so the URL must advertise the
    installed driver. `psycopg[binary]==3.2.1` is the sync driver and requires
    the `postgresql+psycopg://` prefix; a bare `postgresql://` URL is rewritten
    to it so the same DATABASE_URL works for both the app and migrations.
    """

    if database_url.startswith("postgresql+psycopg://"):
        return database_url
    if database_url.startswith("postgresql://"):
        return "postgresql+psycopg://" + database_url[len("postgresql://") :]
    return database_url


def _redacted_url(url: str) -> str:
    """Return the migration URL with every password replaced by `***`.

    A password can reach the URL through userinfo or through a `password`
    query parameter, so both are redacted before the URL is logged.
    """

    parsed = make_url(url)
    query = {
        key: "***" if "password" in key.lower() else value
        for key, value in parsed.query.items()
    }
    return parsed.set(password="***", query=query).render_as_string(hide_password=False)


def get_url() -> str:
    """Return the migration URL, sourced from DATABASE_URL."""

    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL is required to run Alembic migrations")
    url = _psycopg_url(database_url)
    import logging

    logging.getLogger("alembic.runtime.migration").info(
        "Alembic connecting to %s", _redacted_url(url)
    )
    return url


# Online mode: open a real connection and run migrations against it.
def run_migrations_online() -> None:
    ini_section = config.get_section(config.config_ini_section) or {}
    # DATABASE_URL wins over the (blank) sqlalchemy.url in alembic.ini.
    ini_section["sqlalchemy.url"] = get_url()
    connectable = engine_from_config(
        ini_section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(connection=connection)
        with context.begin_transaction():
            context.run_migrations()


# Offline mode: emit SQL to stdout without opening a connection.
def run_migrations_offline() -> None:
    context.configure(
        url=get_url(),
        target_metadata=None,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()