"""Shared middleware for the platform API."""

from __future__ import annotations

from backend.shared.securehub import routing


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
                    scope = {**scope, "headers": headers}
        await self.app(scope, receive, send)
