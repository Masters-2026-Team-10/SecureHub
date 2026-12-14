"""URL handling of backend/alembic/env.py, the migration runner."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from unittest import mock

import alembic
import alembic.context
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
ENV_PY = REPO_ROOT / "backend" / "alembic" / "env.py"


def load_env_module(monkeypatch, database_url: str | None = "postgresql://unit:test@localhost/unit"):
    """Import env.py with the Alembic runtime context stubbed.

    env.py runs migrations at import time against the alembic.context proxy,
    which is uninitialised outside a migration. The stub takes the offline
    path, which needs no database, so the pure helpers can be exercised.
    """
    if database_url is None:
        monkeypatch.delenv("DATABASE_URL", raising=False)
    else:
        monkeypatch.setenv("DATABASE_URL", database_url)
    context = mock.MagicMock()
    context.config.config_file_name = None
    context.is_offline_mode.return_value = True
    monkeypatch.setattr(alembic, "context", context)
    spec = importlib.util.spec_from_file_location("securehub_alembic_env", ENV_PY)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("postgresql+psycopg://user:pass@host:5432/db", "postgresql+psycopg://user:pass@host:5432/db"),
        ("postgresql://user:pass@host:5432/db", "postgresql+psycopg://user:pass@host:5432/db"),
        # The legacy scheme: SQLAlchemy 2.x refuses it, while raw psycopg
        # accepts it, so it must be rewritten or migrations fail alone.
        ("postgres://user:pass@host:5432/db", "postgresql+psycopg://user:pass@host:5432/db"),
    ],
)
def test_psycopg_url_rewrites_every_accepted_postgres_scheme(monkeypatch, url, expected):
    env = load_env_module(monkeypatch)

    assert env._psycopg_url(url) == expected


def test_psycopg_url_leaves_other_schemes_untouched(monkeypatch):
    env = load_env_module(monkeypatch)

    assert env._psycopg_url("sqlite:///tmp/unit.db") == "sqlite:///tmp/unit.db"


def test_get_url_rewrites_the_legacy_scheme(monkeypatch):
    env = load_env_module(monkeypatch, "postgres://user:pass@db.example.invalid:5432/app")

    assert env.get_url() == "postgresql+psycopg://user:pass@db.example.invalid:5432/app"


def test_get_url_requires_database_url(monkeypatch):
    with pytest.raises(RuntimeError, match="DATABASE_URL is required"):
        load_env_module(monkeypatch, database_url=None)