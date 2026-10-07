"""Authenticated client for synchronous reads from the AI service."""

from __future__ import annotations

import os
from typing import Any

import httpx
from fastapi import HTTPException


def _get(path: str) -> dict[str, Any]:
    """Read an AI-owned projection through the internal service boundary."""

    token = os.getenv("INTERNAL_TOKEN")
    if not token:
        raise HTTPException(503, "AI analysis service credential is not configured")
    base_url = os.getenv("AI_SERVICE_URL", "http://ai-analysis:8000").rstrip("/")
    try:
        response = httpx.get(
            base_url + path,
            headers={"Authorization": "Bearer " + token},
            timeout=10,
        )
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        raise HTTPException(exc.response.status_code, "AI analysis service request failed") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(503, "AI analysis service is unavailable") from exc
    return response.json()


def provider_details(project: str) -> dict[str, Any]:
    """Return the AI-owned provider inventory for a project."""

    return _get(f"/api/internal/ai/projects/{project}/provider")


def guardrails(project: str) -> dict[str, Any]:
    """Return the AI-owned guardrail policy for a project."""

    return _get(f"/api/internal/ai/projects/{project}/guardrails")
