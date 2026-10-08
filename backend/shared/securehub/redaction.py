"""Bounded redaction for logs, hosted AI prompts, and stored analysis context."""

from __future__ import annotations

import re
from typing import Any

SECRET_PATTERNS = (
    re.compile(r"(?i)(api[_-]?key|token|secret|password)\s*[:=]\s*[^\s,;]+"),
    re.compile(r"\b(?:sk|ghp|xoxb|xapp)-[A-Za-z0-9_-]{12,}\b"),
)
EMAIL_PATTERN = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
IP_PATTERN = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")


def redact(value: Any, redact_pii: bool = True) -> Any:
    """Recursively redact credential-like strings and optionally PII."""

    if isinstance(value, dict):
        return {key: redact(item, redact_pii) for key, item in value.items()}
    if isinstance(value, list):
        return [redact(item, redact_pii) for item in value]
    if not isinstance(value, str):
        return value
    result = value
    for pattern in SECRET_PATTERNS:
        result = pattern.sub(lambda match: match.group(0).split("=", 1)[0].split(":", 1)[0] + "=[REDACTED]", result)
    if redact_pii:
        result = EMAIL_PATTERN.sub("[EMAIL REDACTED]", result)
        result = IP_PATTERN.sub("[IP REDACTED]", result)
    return result
