"""Versioned API ownership rules shared by gateway and domain services."""

from __future__ import annotations


SERVICE_PATHS = (
    "authentication",
    "projects",
    "scans",
    "findings",
    "ai-analysis",
    "notifications",
    "telegram",
)


def owner(path: str, service: str | None = None) -> str:
    """Return the owning service for a public or internal API path."""

    if path in {"/health", "/ready", "/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc", "/api/v1/openapi-status"}:
        return service or "platform"
    if path.startswith("/api/internal/ai/"):
        return "ai-analysis"
    if path.startswith("/api/internal/scans/"):
        return "scans"
    if path.startswith("/api/internal/scanner-jobs/"):
        return "scans"
    if path.startswith("/api/v1/auth/"):
        return "authentication"
    if path.startswith("/api/v1/telegram/") or "/telegram" in path:
        return "telegram"
    if "/notifications" in path or "/notification-preferences" in path:
        return "notifications"
    if "/ai-" in path or "/ai/" in path or "/analyses" in path or path.endswith("/analysis"):
        return "ai-analysis"
    if "/findings" in path or path.endswith("/insights") or path.endswith("/governance"):
        return "findings"
    if "/scan-types" in path or "/scan-profiles" in path or "/scans" in path:
        return "scans"
    return "projects"


def route_is_owned(path: str, service: str) -> bool:
    """Check whether a route belongs to a service without mutating route state."""

    # Platform-level API routes are not domain-service routes. In particular,
    # ``/api/v1/openapi-status`` is owned by the platform, so passing ``service``
    # to ``owner`` must not make it appear owned by every service.
    return not path.startswith("/api/") or owner(path) == service
