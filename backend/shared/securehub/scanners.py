"""Scanner registry and normalized dispatch metadata."""

from __future__ import annotations

import json
import os
import re
from typing import Any


BUILTIN_SCANNERS: dict[str, dict[str, Any]] = {
    "SAST": {"id": "SAST", "label": "Code scanning", "description": "Git repositories with Semgrep", "targetKind": "repository", "icon": "⌘", "workerUrlEnv": "SEMGREP_WORKER_URL"},
    "DAST": {"id": "DAST", "label": "Website scanning", "description": "Authorized HTTPS sites with ZAP", "targetKind": "url", "icon": "◎", "workerUrlEnv": "ZAP_WORKER_URL"},
}


def scanner_registry(raw: str | None = None) -> dict[str, dict[str, Any]]:
    """Load built-ins plus validated, explicitly configured scanner metadata."""

    scanners = {key: dict(value) for key, value in BUILTIN_SCANNERS.items()}
    raw = os.getenv("SCANNER_REGISTRY_JSON", "").strip() if raw is None else raw.strip()
    if not raw:
        return scanners
    try:
        additions = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise RuntimeError("SCANNER_REGISTRY_JSON must be valid JSON") from exc
    if not isinstance(additions, list):
        raise RuntimeError("SCANNER_REGISTRY_JSON must be a JSON array")
    for item in additions:
        if not isinstance(item, dict):
            raise RuntimeError("each scanner must be an object")
        scanner_id = str(item.get("id", "")).upper()
        if not re.fullmatch(r"[A-Z][A-Z0-9_-]{1,31}", scanner_id) or item.get("targetKind") not in ("repository", "url") or not item.get("workerUrlEnv"):
            raise RuntimeError("each scanner needs a valid id, targetKind, and workerUrlEnv")
        scanners[scanner_id] = {
            "id": scanner_id,
            "label": str(item.get("label") or scanner_id)[:80],
            "description": str(item.get("description") or "External scanner service")[:160],
            "targetKind": item["targetKind"],
            "icon": str(item.get("icon") or "◇")[:4],
            "workerUrlEnv": str(item["workerUrlEnv"]),
        }
    return scanners
