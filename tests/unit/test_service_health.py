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
        "telegram",
        "postgres",
        "rabbitmq",
        "redis",
    ]
    assert all(item["status"] == "up" for item in result["services"])
    assert result["checkedAt"]


def test_platform_health_does_not_probe_object_storage_or_ai(monkeypatch):
    _all_up(monkeypatch)
    ids = set(_by_id(service_health.service_health()))

    assert not ids & {"object-storage", "ai", "integrations"}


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


def _route_as(monkeypatch, email):
    import importlib.util

    import project_service

    # Several services have a module named "routes"; load the projects one by path.
    path = ROOT / "backend" / "services" / "projects" / "routes.py"
    spec = importlib.util.spec_from_file_location("projects_routes", path)
    routes = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(routes)

    monkeypatch.setenv("PLATFORM_ADMIN_EMAILS", "admin@example.test")
    monkeypatch.setattr(project_service, "actor", lambda credential: ("user-1", email, "User"))
    return routes.platform_service_health


def test_platform_admin_gets_service_health(monkeypatch):
    _all_up(monkeypatch)
    route = _route_as(monkeypatch, "admin@example.test")
    assert "checkedAt" in route("session-token")


def test_non_admin_is_refused_service_health(monkeypatch):
    from fastapi import HTTPException

    _all_up(monkeypatch)
    route = _route_as(monkeypatch, "owner@example.test")
    try:
        route("session-token")
    except HTTPException as error:
        assert error.status_code == 403
    else:
        raise AssertionError("non-admin must be refused")
