import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
os.environ.setdefault("DATABASE_URL", "postgresql://unused:unused@localhost/unused")
sys.path.insert(0, str(ROOT / "backend" / "shared"))
sys.path.insert(0, str(ROOT / "backend" / "services" / "projects"))

import service_health  # noqa: E402


class _Connection:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, sql):
        return None


def _all_up(monkeypatch):
    monkeypatch.setenv("RABBITMQ_URL", "amqp://user:secret@rabbitmq:5672/%2f")
    monkeypatch.setenv("REDIS_URL", "redis://redis:6379/0")
    monkeypatch.setattr(service_health, "connect", lambda: _Connection())
    monkeypatch.setattr(service_health, "check_http", lambda url: True)
    monkeypatch.setattr(service_health, "_tcp_open", lambda url, port: True)


def _by_id(result):
    return {item["id"]: item for item in result["services"]}


def test_reports_every_platform_piece_up_in_display_order(monkeypatch):
    _all_up(monkeypatch)
    result = service_health.service_health()

    assert [item["id"] for item in result["services"]] == [
        "api-gateway",
        "authentication",
        "projects",
        "scans",
        "findings",
        "ai-analysis",
        "notifications",
        "postgres",
        "rabbitmq",
        "redis",
    ]
    assert all(item["status"] == "up" for item in result["services"])
    assert result["checkedAt"]


def test_platform_health_leaves_integration_items_to_their_rows(monkeypatch):
    _all_up(monkeypatch)
    ids = set(_by_id(service_health.service_health()))

    assert not ids & {"telegram", "ollama", "object-storage"}


def test_one_unresponsive_service_is_down(monkeypatch):
    _all_up(monkeypatch)
    monkeypatch.setattr(service_health, "check_http", lambda url: "findings" not in url)
    items = _by_id(service_health.service_health())

    assert items["findings"]["status"] == "down"
    assert items["findings"]["detail"] == "Not responding"
    assert items["scans"]["status"] == "up"


def test_optional_redis_is_not_running_rather_than_down(monkeypatch):
    _all_up(monkeypatch)
    monkeypatch.setattr(service_health, "_tcp_open", lambda url, port: port != 6379)
    items = _by_id(service_health.service_health())

    assert items["redis"]["optional"] is True
    assert items["redis"]["status"] == "not_running"
    assert items["redis"]["detail"] == "Not running (optional)"
    assert items["rabbitmq"]["status"] == "up"


def test_unreachable_database_is_down(monkeypatch):
    _all_up(monkeypatch)

    def broken():
        raise RuntimeError("connection refused")

    monkeypatch.setattr(service_health, "connect", broken)
    assert _by_id(service_health.service_health())["postgres"]["status"] == "down"


def test_output_never_contains_internal_urls_or_credentials(monkeypatch):
    _all_up(monkeypatch)
    monkeypatch.setattr(service_health, "check_http", lambda url: False)
    monkeypatch.setattr(service_health, "_tcp_open", lambda url, port: False)
    text = json.dumps(service_health.service_health())
    text += json.dumps(service_health.integration_rows({"configured": False}))

    for secret in ("http://", "amqp://", "redis://", ":8000", "minio:9000", "secret", "user:"):
        assert secret not in text


def test_tcp_check_parses_host_and_port(monkeypatch):
    calls = []

    class _Socket:
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    def connect(address, timeout):
        calls.append(address)
        return _Socket()

    monkeypatch.setattr(service_health.socket, "create_connection", connect)

    assert service_health._tcp_open("amqp://user:pw@rabbitmq:5673/%2f", 5672) is True
    assert service_health._tcp_open("redis://redis/0", 6379) is True
    assert service_health._tcp_open("", 6379) is False
    assert calls == [("rabbitmq", 5673), ("redis", 6379)]


def _integrations(monkeypatch, ai_configured=True):
    for name in ("GITHUB_APP_ID", "GITHUB_PRIVATE_KEY", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "token")
    rows = service_health.integration_rows({"configured": ai_configured, "mode": "ollama"})
    return {item["id"]: item for item in rows}


def test_integrations_have_no_microsoft_and_one_row_each(monkeypatch):
    monkeypatch.setattr(service_health, "check_http", lambda url: True)
    rows = _integrations(monkeypatch)

    assert list(rows) == ["github", "google", "ai", "telegram", "storage"]
    assert rows["github"]["status"] == "not_configured"
    assert rows["ai"]["status"] == "up"
    assert rows["telegram"]["status"] == "up"


def test_storage_row_uses_the_real_minio_probe(monkeypatch):
    monkeypatch.setenv("S3_ENDPOINT", "http://minio:9000")
    monkeypatch.setattr(service_health, "check_http", lambda url: "minio" not in url)
    storage = _integrations(monkeypatch)["storage"]

    assert storage["optional"] is True
    assert storage["status"] == "not_running"
    assert storage["configured"] is False


def test_telegram_row_is_down_when_its_service_is_down(monkeypatch):
    monkeypatch.setattr(service_health, "check_http", lambda url: "telegram" not in url)
    rows = _integrations(monkeypatch, ai_configured=False)

    assert rows["telegram"]["status"] == "down"
    assert rows["ai"]["status"] == "down"


def test_telegram_row_without_token_is_not_configured(monkeypatch):
    monkeypatch.setattr(service_health, "check_http", lambda url: True)
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    rows = {item["id"]: item for item in service_health.integration_rows({"configured": True})}

    assert rows["telegram"]["status"] == "not_configured"
