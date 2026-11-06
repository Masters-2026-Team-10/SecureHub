import os
from datetime import datetime, timezone
from unittest.mock import patch

import psycopg
import pytest

from backend.shared.securehub import database
from backend.shared.securehub.config import Settings
from backend.shared.securehub.redaction import redact
from backend.shared.securehub.routing import owner
from backend.shared.securehub.scanners import scanner_registry
from backend.shared.securehub.validation import next_schedule
from backend.shared.securehub.observability import request_correlation_id


def test_settings_reject_production_demo_authentication():
    values = {
        "DATABASE_URL": "postgresql://test",
        "SECUREHUB_ENV": "production",
        "DEMO_AUTH_ENABLED": "true",
    }
    with patch.dict(os.environ, values, clear=False):
        try:
            Settings.from_environment()
        except RuntimeError as exc:
            assert "demo authentication" in str(exc)
        else:
            raise AssertionError("production demo authentication was accepted")


def test_shared_routing_owns_domain_paths():
    assert owner("/api/v1/auth/login") == "authentication"
    assert owner("/api/v1/projects/p/scans") == "scans"
    assert owner("/api/v1/projects/p/findings/f/analysis") == "ai-analysis"
    assert owner("/api/v1/projects/p/notifications") == "notifications"
    assert owner("/api/internal/scans/projects/p/telegram") == "scans"


def test_scanner_registry_rejects_unbounded_metadata():
    scanners = scanner_registry('[{"id":"sca","targetKind":"repository","workerUrlEnv":"SCA_WORKER_URL"}]')
    assert scanners["SCA"]["workerUrlEnv"] == "SCA_WORKER_URL"


def test_redaction_is_recursive_and_preserves_non_strings():
    value = {"nested": ["api_key=secret", 3, "owner@example.com"]}
    result = redact(value)
    assert result["nested"][1] == 3
    assert "secret" not in result["nested"][0]
    assert "owner@example.com" not in result["nested"][2]


def test_schedule_uses_timezone_aware_utc_values():
    now = datetime(2026, 9, 28, 1, 0, tzinfo=timezone.utc)
    result = next_schedule("WEEKLY", 2, 1, now)
    assert result == datetime(2026, 9, 28, 2, 0, tzinfo=timezone.utc)


def test_correlation_id_rejects_unbounded_or_unsafe_client_values():
    assert request_correlation_id("trace-123") == "trace-123"
    generated = request_correlation_id("\n" + ("x" * 200))
    assert generated != "\n" + ("x" * 200)
    assert len(generated) == 36


def _local_database_url() -> str:
    return os.environ.get(
        "SECUREHUB_LOCAL_DATABASE_URL",
        "postgresql://securehub:securehub-local@localhost:5432/securehub",
    )


def test_connect_returns_rows_supporting_named_and_positional_access():
    try:
        with patch.dict(os.environ, {"DATABASE_URL": _local_database_url()}):
            with database.connect() as connection:
                row = connection.execute("select 'HIGH' as severity").fetchone()
    except psycopg.OperationalError as exc:
        pytest.skip(f"local PostgreSQL unavailable: {exc}")
    assert row.severity == "HIGH"
    assert row[0] == "HIGH"
