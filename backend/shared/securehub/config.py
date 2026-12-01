"""Validated runtime configuration for backend services."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache


def _csv(value: str) -> frozenset[str]:
    return frozenset(item.strip().lower() for item in value.split(",") if item.strip())


def _positive_int(name: str, default: int) -> int:
    """Read a positive integer setting so a typo cannot disable a control."""

    raw = os.getenv(name)
    try:
        value = default if raw is None else int(raw)
    except ValueError as exc:
        raise RuntimeError(f"{name} must be a positive integer") from exc
    if value <= 0:
        raise RuntimeError(f"{name} must be a positive integer")
    return value


@dataclass(frozen=True, slots=True)
class Settings:
    """Environment-backed settings with production invariants checked once."""

    service_name: str
    environment: str
    database_url: str
    auth_provider: str
    scan_provider: str
    allowed_scan_providers: frozenset[str]
    public_url: str
    port: int
    rate_limit_requests: int
    rate_limit_interval_seconds: int
    trusted_proxy_addresses: frozenset[str]

    @classmethod
    def from_environment(cls) -> "Settings":
        environment = os.getenv("SECUREHUB_ENV", "local").lower()
        auth_provider = os.getenv("AUTH_PROVIDER", "database").lower()
        scan_provider = os.getenv("SCAN_PROVIDER", "local").lower()
        allowed = _csv(os.getenv("SCAN_PROVIDERS_ALLOWED", "local"))
        database_url = os.getenv("DATABASE_URL", "")

        if scan_provider not in allowed:
            raise RuntimeError("SCAN_PROVIDER must be included in SCAN_PROVIDERS_ALLOWED")
        if scan_provider != "local":
            raise RuntimeError("this SecureHub baseline currently supports only SCAN_PROVIDER=local")
        if not auth_provider:
            raise RuntimeError("AUTH_PROVIDER must not be empty")

        try:
            port = int(os.getenv("PORT", "8000"))
        except ValueError as exc:
            raise RuntimeError("PORT must be an integer") from exc
        if not 1 <= port <= 65535:
            raise RuntimeError("PORT must be between 1 and 65535")

        return cls(
            service_name=os.getenv("SERVICE_NAME", "platform"),
            environment=environment,
            database_url=database_url,
            auth_provider=auth_provider,
            scan_provider=scan_provider,
            allowed_scan_providers=allowed,
            public_url=os.getenv("PUBLIC_URL", "http://localhost:8080"),
            port=port,
            rate_limit_requests=_positive_int("API_RATE_LIMIT_REQUESTS", 120),
            rate_limit_interval_seconds=_positive_int("API_RATE_LIMIT_INTERVAL_SECONDS", 60),
            trusted_proxy_addresses=frozenset(
                item.strip()
                for item in os.getenv("TRUSTED_PROXY_ADDRESSES", "").split(",")
                if item.strip()
            ),
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return process configuration; tests can clear the cache between cases."""

    return Settings.from_environment()
