"""Shared middleware for the platform API."""

from __future__ import annotations


class SessionIdentityMiddleware:
    """Forward browser session credentials to existing domain route headers."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"].startswith("/api/"):
            headers = list(scope.get("headers", []))
            header_names = {key.lower() for key, _ in headers}
            if b"x-demo-user" not in header_names:
                cookies = next((value for key, value in headers if key.lower() == b"cookie"), b"")
                cookie_values = {}
                for item in cookies.decode("latin-1").split(";"):
                    key, separator, value = item.strip().partition("=")
                    if separator:
                        cookie_values[key] = value
                credential = cookie_values.get("securehub_session")
                if not credential:
                    authorization = next(
                        (value.decode("latin-1") for key, value in headers if key.lower() == b"authorization"),
                        "",
                    )
                    if authorization.lower().startswith("bearer "):
                        credential = authorization[7:].strip()
                if credential:
                    headers.append((b"x-demo-user", credential.encode("latin-1")))
                    scope = {**scope, "headers": headers}
        await self.app(scope, receive, send)
