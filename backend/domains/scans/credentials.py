"""Short-lived credentials scoped to one claimed scanner attempt."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
from typing import Any

from fastapi import HTTPException


def _secret() -> bytes:
    value = os.getenv("SCANNER_EGRESS_SECRET", "")
    if len(value) < 32:
        raise HTTPException(503, "scanner attempt credentials are not configured")
    return value.encode("utf-8")


def require_attempt_signing_configuration() -> None:
    """Fail before claiming work if the API cannot issue a scoped credential."""

    _secret()


def _encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def issue_attempt_credential(
    job_id: str,
    attempt_id: str,
    fencing_token: int,
    expires_at: int,
) -> str:
    """Sign an unforgeable credential valid only for one attempt and its deadline."""

    payload = {
        "jobId": job_id,
        "attemptId": attempt_id,
        "fencingToken": fencing_token,
        "expiresAt": expires_at,
    }
    encoded = _encode(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8"))
    signing_input = f"v1.{encoded}".encode("ascii")
    signature = _encode(hmac.new(_secret(), signing_input, hashlib.sha256).digest())
    return f"v1.{encoded}.{signature}"


def verify_attempt_credential(authorization: str | None) -> dict[str, Any]:
    """Verify signature and expiry; lifecycle/fencing is checked against the DB by callers."""

    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token or len(token) > 2048:
        raise HTTPException(403, "invalid scanner attempt credential")
    try:
        version, encoded, signature = token.split(".", 2)
        signing_input = f"{version}.{encoded}".encode("ascii")
        expected = hmac.new(_secret(), signing_input, hashlib.sha256).digest()
        if version != "v1" or not hmac.compare_digest(_decode(signature), expected):
            raise ValueError("signature mismatch")
        payload = json.loads(_decode(encoded))
        if not isinstance(payload, dict):
            raise ValueError("invalid payload")
        job_id = str(payload["jobId"])
        attempt_id = str(payload["attemptId"])
        fencing_token = int(payload["fencingToken"])
        expires_at = int(payload["expiresAt"])
        if not job_id or not attempt_id or fencing_token < 1 or expires_at <= int(time.time()):
            raise ValueError("expired or invalid claims")
        return {
            "jobId": job_id,
            "attemptId": attempt_id,
            "fencingToken": fencing_token,
            "expiresAt": expires_at,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(403, "invalid scanner attempt credential") from exc
