"""Shared middleware for the platform API."""

from __future__ import annotations

import hashlib
import logging
import math
import time
from collections.abc import Callable
from ipaddress import ip_address

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers
from starlette.responses import JSONResponse

from backend.domains.authentication.auth_service import csrf_proof_valid
from backend.shared.securehub import routing
from backend.shared.securehub.database import connect
from backend.shared.securehub.security import actor as resolve_actor
from backend.shared.securehub.config import get_settings

logger = logging.getLogger(__name__)


class SessionIdentityMiddleware:
    """Forward browser session credentials to existing domain route headers."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"].startswith("/api/"):
            headers = list(scope.get("headers", []))
            header_names = {key.lower() for key, _ in headers}
            if b"x-demo-user" not in header_names:
                request_headers = {}
                for key, value in headers:
                    request_headers.setdefault(
                        key.decode("latin-1"), value.decode("latin-1")
                    )

                routed_headers = routing.add_session_header(request_headers)
                credential = routed_headers.get("x-demo-user")
                if credential:
                    headers.append((b"x-demo-user", credential.encode("latin-1")))
                    scope["headers"] = headers
        await self.app(scope, receive, send)


class CsrfProtectionMiddleware:
    """Require session-bound proof for unsafe requests carrying the session cookie."""

    _SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS", "TRACE"})
    _SESSION_CREATION_PATHS = frozenset(
        {"/api/v1/auth/login", "/api/v1/auth/cognito/session"}
    )

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return
        # Scanner proxy requests are authenticated by a signed attempt token,
        # not by a browser session cookie or CSRF proof.
        if scope["path"] == "/api/internal/scanner-egress/authorize":
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "GET").upper()
        headers = Headers(scope=scope)
        credential = routing.session_cookie(dict(headers))
        if (
            method in self._SAFE_METHODS
            or not credential
            or scope["path"] in self._SESSION_CREATION_PATHS
        ):
            await self.app(scope, receive, send)
            return

        if not csrf_proof_valid(credential, headers.get("x-csrf-token")):
            response = JSONResponse(
                {"detail": "CSRF validation failed."},
                status_code=403,
            )
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)


class RateLimitMiddleware:
    """Apply a bounded, process-local fixed-window limit to API callers."""

    _OVERFLOW_KEY = "overflow"
    _VALID_CACHE_TTL = 60.0
    _DEFAULT_VALID_CREDENTIAL_CAPACITY = 10_000

    def __init__(
        self,
        app,
        *,
        limit: int,
        window_seconds: int,
        trusted_proxy_ips: frozenset[str] = frozenset(),
        max_callers: int = 10_000,
        max_valid_credentials: int = 10_000,
        clock: Callable[[], float] = time.monotonic,
    ):
        if limit <= 0 or window_seconds <= 0 or max_callers <= 0:
            raise ValueError("rate-limit values must be positive")
        if max_valid_credentials <= 0:
            raise ValueError("rate-limit values must be positive")
        self.app = app
        self.limit = limit
        self.window_seconds = window_seconds
        self.trusted_proxy_ips = frozenset(str(ip_address(value)) for value in trusted_proxy_ips)
        self.max_callers = max_callers
        self.max_valid_credentials = max_valid_credentials
        self.clock = clock
        self._counters: dict[str, tuple[float, int]] = {}
        self._overflow_counter: tuple[float, int] | None = None
        self._valid_credentials: dict[str, float] = {}

    def _client_address(self, scope) -> str:
        client = scope.get("client")
        peer = client[0] if client else "unknown"
        if peer not in self.trusted_proxy_ips:
            return peer

        forwarded = Headers(scope=scope).get("x-forwarded-for", "")
        addresses = [item.strip() for item in forwarded.split(",") if item.strip()]
        if not addresses:
            return peer
        try:
            parsed = [ip_address(item) for item in addresses]
        except ValueError:
            return peer
        for address in reversed(parsed):
            if str(address) not in self.trusted_proxy_ips:
                return str(address)
        return str(parsed[0])

    async def _caller_key(self, scope) -> str:
        headers = Headers(scope=scope)
        routed = routing.add_session_header(dict(headers))
        credential = routed.get("x-demo-user")
        # No-I/O IP-bucket check: if no credential, fall back to IP bucket
        # without any database or I/O.
        if not credential:
            return f"ip:{self._client_address(scope)}"
        # Check cache for previously validated valid credential.
        now = self.clock()
        if credential in self._valid_credentials and now < self._valid_credentials[credential]:
            digest = hashlib.sha256(credential.encode("utf-8")).hexdigest()
            return f"session:{digest}"
        # Validate the credential via resolve_actor using threadpool
        # so this does not block the synchronous request loop.
        try:
            await run_in_threadpool(
                resolve_actor,
                credential,
                connect,
                get_settings().auth_provider,
            )
        except Exception as exc:
            logger.warning(
                "Rate-limit credential lookup failed: %s",
                exc,
            )
            # Fall back to IP bucket so invalid credentials cannot reset the limit.
            return f"ip:{self._client_address(scope)}"
        # Remove expired entries before inserting, then enforce a finite capacity.
        expired_credentials = [
            key
            for key, expires_at in self._valid_credentials.items()
            if now >= expires_at
        ]
        for key in expired_credentials:
            self._valid_credentials.pop(key, None)
        self._valid_credentials[credential] = now + self._VALID_CACHE_TTL
        while len(self._valid_credentials) > self.max_valid_credentials:
            self._valid_credentials.pop(next(iter(self._valid_credentials)), None)
        digest = hashlib.sha256(credential.encode("utf-8")).hexdigest()
        return f"session:{digest}"

    def _prune(self, now: float) -> None:
        expired = [
            key
            for key, (started_at, _) in self._counters.items()
            if now >= started_at + self.window_seconds
        ]
        for key in expired:
            self._counters.pop(key, None)
        expired_credentials = [
            key
            for key, expires_at in self._valid_credentials.items()
            if now >= expires_at
        ]
        for key in expired_credentials:
            self._valid_credentials.pop(key, None)
        if self._overflow_counter and now >= self._overflow_counter[0] + self.window_seconds:
            self._overflow_counter = None

    def _retry_after(self, key: str, now: float) -> int | None:
        # Check the caller's counter and expiry before scanning all counters:
        # skip pruning for an existing caller with an unexpired counter, and
        # prune when that counter has expired or a new caller needs admission.
        counter = self._counters.get(key)
        if counter is None or now >= counter[0] + self.window_seconds:
            self._prune(now)
        # Re-read after possible pruning.
        counter = self._counters.get(key)
        if counter is None and len(self._counters) >= self.max_callers:
            key = self._OVERFLOW_KEY
            counter = self._overflow_counter
            overflow = True
        else:
            overflow = False

        # Preserve expiry handling before applying capacity and overflow rules.
        if counter is None or now >= counter[0] + self.window_seconds:
            counter = (now, 1)
        else:
            counter = (counter[0], counter[1] + 1)

        if overflow:
            self._overflow_counter = counter
        else:
            self._counters[key] = counter

        if counter[1] <= self.limit:
            return None
        remaining = counter[0] + self.window_seconds - now
        return max(1, math.ceil(remaining))

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return

        # Egress authorization is called once per CONNECT and periodically for
        # open tunnels. Valid attempt tokens already have a narrow scope and
        # expiry; charging those internal proxy checks to the public IP bucket
        # would throttle concurrent scans. Invalid tokens still use the normal
        # public rate limit.
        if scope["path"] == "/api/internal/scanner-egress/authorize":
            try:
                from backend.domains.scans.credentials import verify_attempt_credential

                verify_attempt_credential(Headers(scope=scope).get("authorization"))
            except Exception:
                pass
            else:
                await self.app(scope, receive, send)
                return

        now = self.clock()
        headers = Headers(scope=scope)
        routed = routing.add_session_header(dict(headers))
        credential = routed.get("x-demo-user")
        # For credentials that are not already known to be valid, check the
        # shared IP bucket before any credential validation I/O so an
        # exhausted IP limit rejects first.
        if not (
            credential
            and credential in self._valid_credentials
            and now < self._valid_credentials[credential]
        ):
            ip = self._client_address(scope)
            ip_key = f"ip:{ip}"
            ip_counter = self._counters.get(ip_key)
            if (
                ip_counter is not None
                and now < ip_counter[0] + self.window_seconds
                and ip_counter[1] >= self.limit
            ):
                retry_after = max(1, math.ceil(ip_counter[0] + self.window_seconds - now))
                response = JSONResponse(
                    {"detail": "Rate limit exceeded; retry later."},
                    status_code=429,
                    headers={"Retry-After": str(retry_after)},
                )
                await response(scope, receive, send)
                return

        retry_after = self._retry_after(await self._caller_key(scope), self.clock())
        if retry_after is not None:
            response = JSONResponse(
                {"detail": "Rate limit exceeded; retry later."},
                status_code=429,
                headers={"Retry-After": str(retry_after)},
            )
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)
