"""Shared middleware for the platform API."""

from __future__ import annotations

import hashlib
import ipaddress
import json
import math
import time
from collections.abc import Iterable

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
