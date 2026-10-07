"""Authenticated client for synchronous calls to the AI service."""

from __future__ import annotations

import os
from typing import Any

import httpx
from fastapi import HTTPException


def _payload(value: Any) -> Any:
    """Serialize a Pydantic payload without coupling to one major version."""

    if hasattr(value, "model_dump"):
        return value.model_dump()
    if hasattr(value, "dict"):
        return value.dict()
    return value


def _request(
    method: str,
    path: str,
    *,
    user_id: str | None = None,
    payload: Any = None,
    params: dict[str, Any] | None = None,
    timeout: float = 30,
) -> dict[str, Any] | list[Any]:
    """Call an AI-owned contract through the authenticated service boundary."""

    token = os.getenv("INTERNAL_TOKEN")
    if not token:
        raise HTTPException(503, "AI analysis service credential is not configured")
    base_url = os.getenv("AI_SERVICE_URL", "http://ai-analysis:8000").rstrip("/")
    headers = {"Authorization": "Bearer " + token}
    if user_id:
        headers["X-Internal-User-Id"] = str(user_id)
    try:
        response = httpx.request(
            method,
            base_url + path,
            headers=headers,
            json=_payload(payload) if payload is not None else None,
            params=params,
            timeout=timeout,
        )
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        detail = "AI analysis service request failed"
        try:
            body = exc.response.json()
            if isinstance(body, dict) and body.get("detail"):
                detail = str(body["detail"])
        except (ValueError, TypeError):
            pass
        raise HTTPException(exc.response.status_code, detail) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(503, "AI analysis service is unavailable") from exc
    return response.json()


def _get(path: str) -> dict[str, Any]:
    """Read an AI-owned projection through the internal service boundary."""

    result = _request("GET", path, timeout=10)
    return result if isinstance(result, dict) else {}


def provider_details(project: str) -> dict[str, Any]:
    """Return the AI-owned provider inventory for a project."""

    return _get(f"/api/internal/ai/projects/{project}/provider")


def guardrails(project: str) -> dict[str, Any]:
    """Return the AI-owned guardrail policy for a project."""

    return _get(f"/api/internal/ai/projects/{project}/guardrails")


def telegram_chat(project: str, payload: Any) -> dict[str, Any]:
    """Request a bounded Telegram answer from the AI service."""

    result = _request(
        "POST",
        f"/api/internal/ai/projects/{project}/telegram-chat",
        payload=payload,
        timeout=90,
    )
    return result if isinstance(result, dict) else {}


def scan_analysis(project: str, scan_id: str, *, user_id: str | None = None, force: bool = False) -> dict[str, Any]:
    """Create or reuse an analysis through the AI-owned contract."""

    result = _request(
        "POST",
        f"/api/internal/ai/compat/projects/{project}/scans/{scan_id}/analysis",
        user_id=user_id,
        params={"force": force},
        timeout=390,
    )
    return result if isinstance(result, dict) else {}


def finding_analysis(project: str, finding_id: str, *, user_id: str, force: bool = False) -> dict[str, Any]:
    """Create or reuse a finding analysis through the AI-owned contract."""

    result = _request(
        "POST",
        f"/api/internal/ai/compat/projects/{project}/findings/{finding_id}/analysis",
        user_id=user_id,
        params={"force": force},
        timeout=390,
    )
    return result if isinstance(result, dict) else {}


def ai_settings(project: str, *, user_id: str, payload: Any = None, write: bool = False) -> dict[str, Any]:
    """Read or update project AI settings through the AI-owned contract."""

    result = _request(
        "PUT" if write else "GET",
        f"/api/internal/ai/compat/projects/{project}/ai-settings",
        user_id=user_id,
        payload=payload if write else None,
    )
    return result if isinstance(result, dict) else {}


def ai_guardrails(project: str, *, user_id: str, payload: Any = None, write: bool = False) -> dict[str, Any]:
    """Read or update project AI guardrails through the AI-owned contract."""

    result = _request(
        "PUT" if write else "GET",
        f"/api/internal/ai/compat/projects/{project}/ai-guardrails",
        user_id=user_id,
        payload=payload if write else None,
    )
    return result if isinstance(result, dict) else {}


def analyses(
    project: str,
    *,
    user_id: str,
    scan_id: str | None = None,
    finding_id: str | None = None,
) -> list[Any]:
    """List project analyses through the AI-owned contract."""

    result = _request(
        "GET",
        f"/api/internal/ai/compat/projects/{project}/analyses",
        user_id=user_id,
        params={"scan_id": scan_id, "finding_id": finding_id},
    )
    return result if isinstance(result, list) else []


def conversations(project: str, *, user_id: str) -> list[Any]:
    """List project AI conversations through the AI-owned contract."""

    result = _request(
        "GET",
        f"/api/internal/ai/compat/projects/{project}/ai/conversations",
        user_id=user_id,
    )
    return result if isinstance(result, list) else []


def conversation_messages(project: str, conversation_id: str, *, user_id: str) -> list[Any]:
    """List conversation messages through the AI-owned contract."""

    result = _request(
        "GET",
        f"/api/internal/ai/compat/projects/{project}/ai/conversations/{conversation_id}/messages",
        user_id=user_id,
    )
    return result if isinstance(result, list) else []


def chat(project: str, payload: Any, *, user_id: str) -> dict[str, Any]:
    """Send a project chat message through the AI-owned contract."""

    result = _request(
        "POST",
        f"/api/internal/ai/compat/projects/{project}/ai/chat",
        user_id=user_id,
        payload=payload,
        timeout=390,
    )
    return result if isinstance(result, dict) else {}


def internal_scan_analysis(project: str, scan_id: str) -> dict[str, Any]:
    """Trigger automatic analysis using the AI service's worker contract."""

    result = _request(
        "POST",
        f"/api/internal/ai/projects/{project}/scans/{scan_id}",
        timeout=390,
    )
    return result if isinstance(result, dict) else {}
