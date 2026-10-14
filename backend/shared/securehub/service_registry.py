"""Explicit service ownership metadata used by composition and tests."""

from __future__ import annotations

SERVICE_MODULES = {
    "authentication": "authentication",
    "projects": "projects",
    "scans": "scans",
    "findings": "findings",
    "ai-analysis": "ai_analysis",
    "notifications": "notifications",
    "telegram": "telegram",
}

DOMAIN_TABLES = {
    "authentication": frozenset({"users", "external_identities", "auth_sessions"}),
    "projects": frozenset({"projects", "project_members", "invitations", "repositories", "security_documents"}),
    "scans": frozenset({
        "scan_requests", "scan_profiles", "scan_jobs", "scan_attempts",
        "scan_attempt_results", "outbox_events", "inbox_events",
    }),
    "findings": frozenset({"findings", "finding_events", "comments", "audit_logs"}),
    "ai-analysis": frozenset({"project_ai_settings", "project_ai_guardrails", "ai_analyses", "ai_conversations", "ai_chat_messages"}),
    "notifications": frozenset({"notifications", "notification_preferences"}),
    "telegram": frozenset({"telegram_connections", "telegram_challenges", "telegram_updates", "telegram_deliveries"}),
}


def service_name(module_name: str) -> str:
    """Return the service owning a backend package name."""

    for service, package in SERVICE_MODULES.items():
        if package == module_name:
            return service
    raise KeyError(f"unknown service module: {module_name}")
