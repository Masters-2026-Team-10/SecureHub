"""Request observability that never reflects unbounded client data."""

from __future__ import annotations

import re
import uuid
from contextvars import ContextVar

from opentelemetry import trace
from starlette.middleware.base import BaseHTTPMiddleware

correlation_id: ContextVar[str] = ContextVar("securehub_correlation_id", default="-")
_SAFE_ID = re.compile(r"^[A-Za-z0-9._:-]{1,96}$")


def request_correlation_id(value: str | None) -> str:
    """Accept a bounded trace identifier or create a fresh one."""

    return value if value and _SAFE_ID.fullmatch(value) else str(uuid.uuid4())


class CorrelationIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        identifier = request_correlation_id(request.headers.get("x-correlation-id"))
        token = correlation_id.set(identifier)
        # Links the server span to the correlation ID; a no-op when tracing is off.
        trace.get_current_span().set_attribute("securehub.correlation_id", identifier)
        try:
            response = await call_next(request)
            response.headers["x-correlation-id"] = identifier
            return response
        finally:
            correlation_id.reset(token)


def install_observability(application) -> None:
    """Install the shared correlation-ID middleware on a FastAPI app."""

    application.add_middleware(CorrelationIdMiddleware)
