"""Security-sensitive validation and deterministic policy helpers."""

from __future__ import annotations

import calendar
import ipaddress
import os
import socket
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from fastapi import HTTPException

LOCAL_DAST_FIXTURE = "http://vulnerable-web:3000"


def _public_addresses(hostname: str) -> set[str]:
    try:
        return {item[4][0] for item in socket.getaddrinfo(hostname, 443, type=socket.SOCK_STREAM)}
    except socket.gaierror as exc:
        raise HTTPException(400, "website hostname could not be resolved") from exc


def validate_public_document_url(value: str) -> str:
    parsed = urlparse(value)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.port not in (None, 443):
        raise HTTPException(400, "document URL must be public HTTPS on port 443")
    addresses = _public_addresses(parsed.hostname)
    if not addresses or any(not ipaddress.ip_address(address).is_global for address in addresses):
        raise HTTPException(400, "private, loopback, link-local, and reserved document hosts are blocked")
    return value


def is_local_dast_fixture(value: str) -> bool:
    return os.getenv("SECUREHUB_ENV", "local").lower() == "local" and value.strip().rstrip("/") == LOCAL_DAST_FIXTURE


def validate_scan_target_url(value: str) -> str:
    normalized = value.strip().rstrip("/")
    if is_local_dast_fixture(normalized):
        return normalized
    parsed = urlparse(normalized)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.port not in (None, 443) or parsed.fragment:
        raise HTTPException(400, f"website targets must be public HTTPS URLs without credentials, fragments, or non-standard ports; local development permits only {LOCAL_DAST_FIXTURE}")
    addresses = _public_addresses(parsed.hostname)
    if not addresses or any(not ipaddress.ip_address(address).is_global for address in addresses):
        raise HTTPException(400, "private, loopback, link-local, and reserved website targets are blocked")
    return normalized or value.strip()


def next_schedule(frequency: str, hour: int, day: int, now: datetime | None = None) -> datetime | None:
    now = now or datetime.now(timezone.utc)
    candidate = now.replace(hour=hour, minute=0, second=0, microsecond=0)
    if frequency == "DAILY":
        return candidate if candidate > now else candidate + timedelta(days=1)
    if frequency == "WEEKLY":
        candidate += timedelta(days=((day - 1) - candidate.weekday()) % 7)
        return candidate if candidate > now else candidate + timedelta(days=7)
    if frequency == "MONTHLY":
        year, month = now.year, now.month
        candidate = now.replace(day=min(day, calendar.monthrange(year, month)[1]), hour=hour, minute=0, second=0, microsecond=0)
        if candidate <= now:
            month += 1
            if month == 13:
                year, month = year + 1, 1
            candidate = candidate.replace(year=year, month=month, day=min(day, calendar.monthrange(year, month)[1]))
        return candidate
    return None
