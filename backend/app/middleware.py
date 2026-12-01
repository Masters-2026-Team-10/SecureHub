"""Shared middleware for the platform API."""

from __future__ import annotations

import hashlib
import ipaddress
import json
import math
import time
from collections.abc import Iterable

from backend.shared.securehub import routing
from backend.shared.securehub.security import csrf_token_valid

UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})

# Sign-in exchanges establish a session instead of acting on an existing one, so
# they cannot carry proof derived from that session.
CSRF_EXEMPT_PATHS = frozenset(
    {
        "/api/v1/auth/login",
        "/api/v1/auth/cognito/session",
    }
)

# Immediate peers inside a container network are the deployed proxy chain.
_PRIVATE_PROXY_NETWORKS = tuple(
    ipaddress.ip_network(value)
    for value in (
        "127.0.0.0/8",
        "::1/128",
        "10.0.0.0/8",
        "172.16.0.0/12",
        "192.168.0.0/16",
        "fc00::/7",
        "fe80::/10",
    )
)


def _header_values(scope) -> dict[str, str]:
    """Decode request headers once, keeping the first value of each name."""

    values: dict[str, str] = {}
    for key, value in scope.get("headers", []):
        values.setdefault(key.decode("latin-1").lower(), value.decode("latin-1"))
    return values


async def _send_json(
    send,
    status: int,
    detail: str,
    extra_headers: Iterable[tuple[bytes, bytes]] = (),
) -> None:
    """Send a minimal JSON error response from an ASGI middleware."""

    body = json.dumps({"detail": detail}).encode("utf-8")
    headers = [
        (b"content-type", b"application/json"),
        (b"content-length", str(len(body)).encode("ascii")),
        *extra_headers,
    ]
    await send({"type": "http.response.start", "status": status, "headers": headers})
    await send({"type": "http.response.body", "body": body})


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
    """Require session-bound CSRF proof on unsafe cookie-authenticated requests."""

    def __init__(self, app, exempt_paths: frozenset[str] = CSRF_EXEMPT_PATHS):
        self.app = app
        self.exempt_paths = exempt_paths

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["method"] in UNSAFE_METHODS:
            path = scope["path"]
            if path.startswith("/api/") and path not in self.exempt_paths:
                request_headers = _header_values(scope)
                # Explicit bearer tokens are not ambient browser credentials.
                if routing.bearer_token(request_headers) is None:
                    credential = routing.session_cookie(request_headers)
                    if credential:
                        submitted = request_headers.get("x-csrf-token")
                        if not csrf_token_valid(credential, submitted):
                            await _send_json(
                                send,
                                403,
                                "CSRF verification failed. Refresh the page and retry.",
                            )
                            return
        await self.app(scope, receive, send)


class RateLimitMiddleware:
    """Apply one broad fixed-window rate limit to API callers per process."""

    # A hard cap keeps caller tracking bounded; beyond it, new callers share
    # one overflow bucket rather than growing the map without limit.
    MAX_TRACKED_CALLERS = 10_000

    def __init__(
        self,
        app,
        *,
        limit: int,
        interval_seconds: int,
        trusted_proxy_addresses: frozenset[str] = frozenset(),
    ):
        self.app = app
        self.limit = limit
        self.interval_seconds = interval_seconds
        self.trusted_networks = _PRIVATE_PROXY_NETWORKS + tuple(
            ipaddress.ip_network(value) for value in trusted_proxy_addresses
        )
        # window index -> requests counted; restarting the process clears it.
        self._windows: dict[str, tuple[int, int]] = {}

    def _is_trusted_proxy(self, address: str) -> bool:
        try:
            parsed = ipaddress.ip_address(address)
        except ValueError:
            return False
        if isinstance(parsed, ipaddress.IPv6Address) and parsed.ipv4_mapped:
            parsed = parsed.ipv4_mapped
        return any(parsed in network for network in self.trusted_networks)

    def _client_address(self, scope, request_headers: dict[str, str]) -> str:
        peer = (scope.get("client") or (None,))[0]
        peer = str(peer) if peer else ""
        if not peer or not self._is_trusted_proxy(peer):
            return peer
        forwarded = request_headers.get("x-forwarded-for", "")
        # Take the rightmost hop the trusted chain cannot vouch for; the proxy
        # appended (or replaced) that entry, so a client-supplied prefix is ignored.
        for hop in reversed([item.strip() for item in forwarded.split(",") if item.strip()]):
            if not self._is_trusted_proxy(hop):
                return hop
        return forwarded.split(",")[-1].strip() if forwarded.strip() else peer

    def _caller_key(self, scope, request_headers: dict[str, str]) -> str:
        credential = routing.session_cookie(request_headers) or routing.bearer_token(
            request_headers
        )
        if credential:
            digest = hashlib.sha256(credential.encode("utf-8")).hexdigest()
            return f"credential:{digest}"
        return f"address:{self._client_address(scope, request_headers)}"

    def _prune(self, window: int) -> None:
        """Drop counters from earlier windows so the map stays bounded."""

        stale = [key for key, (current, _) in self._windows.items() if current != window]
        for key in stale:
            del self._windows[key]

    def _bounded_key(self, key: str, window: int) -> str:
        if key in self._windows or len(self._windows) < self.MAX_TRACKED_CALLERS:
            return key
        self._prune(window)
        if key in self._windows or len(self._windows) < self.MAX_TRACKED_CALLERS:
            return key
        return "overflow"

    def _consume(self, key: str) -> tuple[bool, int]:
        now = time.monotonic()
        window = int(now // self.interval_seconds)
        key = self._bounded_key(key, window)
        current, spent = self._windows.get(key, (window, 0))
        if current != window:
            current, spent = window, 0
        if spent >= self.limit:
            retry_after = max(
                1,
                math.ceil((window + 1) * self.interval_seconds - now),
            )
            return False, retry_after
        self._windows[key] = (current, spent + 1)
        return True, 0

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"].startswith("/api/"):
            request_headers = _header_values(scope)
            allowed, retry_after = self._consume(
                self._caller_key(scope, request_headers)
            )
            if not allowed:
                await _send_json(
                    send,
                    429,
                    "API rate limit exceeded. Retry after the indicated delay.",
                    [(b"retry-after", str(retry_after).encode("ascii"))],
                )
                return
        await self.app(scope, receive, send)
