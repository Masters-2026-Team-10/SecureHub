"""Live health probes for the Integrations page.

`service_health()` is the Owner-only list of platform pieces. Telegram, Ollama and MinIO are not in
it: their live state is shown once, on their integration row, through the probes below.
Checks run from the Projects service, which shares the control network with every target.
Results carry only short, safe text: internal URLs, hosts and credentials never leave this module.
"""

from __future__ import annotations

import os
import socket
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Callable
from urllib.parse import urlparse

import httpx

from securehub.database import connect

CHECK_TIMEOUT_SECONDS = 2.0

# Same env vars and defaults as the API gateway's service map.
APPLICATION_SERVICES = (
    ("api-gateway", "API gateway", "API_GATEWAY_URL", "http://api-gateway:8000"),
    ("authentication", "Authentication", "AUTHENTICATION_SERVICE_URL", "http://authentication:8000"),
    ("projects", "Projects", "PROJECTS_SERVICE_URL", "http://projects:8000"),
    ("scans", "Scans", "SCANS_SERVICE_URL", "http://scans:8000"),
    ("findings", "Findings", "FINDINGS_SERVICE_URL", "http://findings:8000"),
    ("ai-analysis", "AI analysis", "AI_SERVICE_URL", "http://ai-analysis:8000"),
    ("notifications", "Notifications", "NOTIFICATIONS_SERVICE_URL", "http://notifications:8000"),
)

UP = "up"
DOWN = "down"
NOT_RUNNING = "not_running"
NOT_CONFIGURED = "not_configured"
OPTIONAL_DETAIL = "Not running (optional)"


def _row(
    item_id: str,
    name: str,
    group: str,
    status: str,
    detail: str,
    started: float,
    optional: bool = False,
) -> dict[str, Any]:
    return {
        "id": item_id,
        "name": name,
        "group": group,
        "optional": optional,
        "status": status,
        "detail": detail,
        "latencyMs": round((time.monotonic() - started) * 1000),
    }


def check_http(url: str) -> bool:
    """True when the URL answers 200 within the check timeout."""

    try:
        return httpx.get(url, timeout=CHECK_TIMEOUT_SECONDS).status_code == 200
    except httpx.HTTPError:
        return False


def _tcp_open(url: str, default_port: int) -> bool:
    parsed = urlparse(url)
    if not parsed.hostname:
        return False
    try:
        with socket.create_connection((parsed.hostname, parsed.port or default_port), CHECK_TIMEOUT_SECONDS):
            return True
    except OSError:
        return False


def _application_check(item_id: str, name: str, env: str, default: str) -> Callable[[], dict[str, Any]]:
    def check() -> dict[str, Any]:
        started = time.monotonic()
        url = os.getenv(env, default).rstrip("/") + "/health"
        ok = check_http(url)
        return _row(item_id, name, "Application", UP if ok else DOWN, "OK" if ok else "Not responding", started)

    return check


def _postgres() -> dict[str, Any]:
    started = time.monotonic()
    try:
        with connect() as connection:
            connection.execute("select 1")
        return _row("postgres", "PostgreSQL", "Infrastructure", UP, "OK", started)
    except Exception:  # noqa: BLE001 - any driver error means the database is unusable
        return _row("postgres", "PostgreSQL", "Infrastructure", DOWN, "Not responding", started)


def _rabbitmq() -> dict[str, Any]:
    started = time.monotonic()
    ok = _tcp_open(os.getenv("RABBITMQ_URL", ""), 5672)
    return _row("rabbitmq", "RabbitMQ", "Infrastructure", UP if ok else DOWN, "OK" if ok else "Not responding", started)


def _redis() -> dict[str, Any]:
    # Redis is optional: it only starts with the future-infrastructure profile.
    started = time.monotonic()
    ok = _tcp_open(os.getenv("REDIS_URL", ""), 6379)
    return _row(
        "redis", "Redis", "Infrastructure", UP if ok else NOT_RUNNING, "OK" if ok else OPTIONAL_DETAIL, started, True
    )


def check_object_storage() -> bool:
    """True when the optional MinIO object store answers its liveness probe."""

    endpoint = os.getenv("S3_ENDPOINT", "").strip().rstrip("/")
    return bool(endpoint) and check_http(endpoint + "/minio/health/live")


def telegram_service_up() -> bool:
    """True when the Telegram service answers its health probe."""

    return check_http(os.getenv("TELEGRAM_SERVICE_URL", "http://telegram:8000").rstrip("/") + "/health")


def service_health() -> dict[str, Any]:
    """Run every platform check in parallel and return them in a stable display order."""

    checks: list[Callable[[], dict[str, Any]]] = [
        *(_application_check(*service) for service in APPLICATION_SERVICES),
        _postgres,
        _rabbitmq,
        _redis,
    ]
    with ThreadPoolExecutor(max_workers=len(checks)) as pool:
        services = list(pool.map(lambda check: check(), checks))
    return {"checkedAt": datetime.now(timezone.utc).isoformat(), "services": services}


def _integration(item_id: str, name: str, mode: str, status: str, optional: bool = False) -> dict[str, Any]:
    return {
        "id": item_id,
        "name": name,
        "mode": mode,
        "status": status,
        "configured": status == UP,
        "optional": optional,
    }


def integration_rows(ai: dict[str, Any]) -> list[dict[str, Any]]:
    """Integrations with live status where it can be checked, so each item is shown once.

    `ai` is the AI service's availability projection (`configured` = Ollama usable).
    """

    def configured(*names: str) -> bool:
        return all(os.getenv(name) for name in names)

    github = UP if configured("GITHUB_APP_ID", "GITHUB_PRIVATE_KEY") else NOT_CONFIGURED
    google = UP if configured("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET") else NOT_CONFIGURED
    if not configured("TELEGRAM_BOT_TOKEN"):
        telegram = NOT_CONFIGURED
    else:
        telegram = UP if telegram_service_up() else DOWN
    storage = UP if check_object_storage() else NOT_RUNNING
    return [
        _integration("github", "GitHub App", "live", github),
        _integration("google", "Google OIDC", "live", google),
        _integration("ai", "AI provider (Ollama)", str(ai.get("mode", "ollama")), UP if ai.get("configured") else DOWN),
        _integration("telegram", "Telegram bot", "live", telegram),
        _integration(
            "storage",
            "S3-compatible evidence (MinIO)",
            "local" if os.getenv("SECUREHUB_ENV") == "local" else "live",
            storage,
            optional=True,
        ),
    ]
