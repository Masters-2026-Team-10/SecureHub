"""Semgrep worker entrypoint for the durable scanner queue."""

from __future__ import annotations

import json
import os
import tempfile
import threading
import urllib.parse
from typing import Any

from runtime import redact_scanner_secret, run_process, scanner_process_environment, serve_health


def _failure(message: str, code: str, raw: dict[str, Any] | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    report = raw or {"tool": "semgrep", "error": message}
    return (
        {"outcome": "FAILED", "scanner": "semgrep", "parserVersion": "2", "findings": [], "error": message, "failureCode": code},
        report,
    )


def _split_semgrep_errors(errors: list[Any]) -> tuple[dict[str, int], bool]:
    """Summarize Semgrep's non-fatal warnings and detect fatal errors.

    Semgrep reports per-file syntax problems and rule timeouts at level "warn";
    the findings it did produce stay usable, so those must not mark the whole
    scan incomplete. Any other entry (level "error", or no level at all) means
    the result itself cannot be trusted.
    """

    summary = {"count": 0, "syntax": 0, "timeouts": 0, "other": 0}
    has_errors = False
    for entry in errors:
        if not isinstance(entry, dict) or str(entry.get("level") or "").lower() != "warn":
            has_errors = True
            continue
        message = str(entry.get("message") or "")
        summary["count"] += 1
        if message.startswith("Syntax error"):
            summary["syntax"] += 1
        elif message.startswith("Timeout"):
            summary["timeouts"] += 1
        else:
            summary["other"] += 1
    return summary, has_errors


def _scan_outcome(timed_out: bool, has_errors: bool, return_code: int) -> str:
    """Map the Semgrep run to the worker outcome; warnings keep the scan successful."""

    if timed_out:
        return "FAILED"
    if has_errors:
        return "INCOMPLETE"
    return "SUCCEEDED" if return_code in (0, 1) else "FAILED"


def _relative_location(path: str, source_path: str) -> str:
    """Report a finding's file relative to the scanned source, not the checkout directory."""

    root = source_path.rstrip("/") + "/"
    return path.removeprefix(root)


def run_scan(
    snapshot: dict[str, Any],
    cancelled: threading.Event,
    egress_credential: str | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Clone only approved public GitHub sources and return raw plus normalized output."""

    source_path = str(snapshot.get("path") or "/fixtures/source")
    work: tempfile.TemporaryDirectory[str] | None = None
    if snapshot.get("repoUrl"):
        repo_url = str(snapshot["repoUrl"])
        parsed = urllib.parse.urlparse(repo_url)
        if parsed.scheme != "https" or parsed.hostname not in {"github.com", "www.github.com"} or not parsed.path.endswith(".git"):
            return _failure("repository clone URL is not authorized", "REPOSITORY_NOT_AUTHORIZED")
        if not egress_credential:
            return _failure("scanner attempt credential is unavailable", "SCANNER_CREDENTIAL_MISSING")
        branch = str(snapshot.get("branch") or "main")
        if not branch or len(branch) > 200 or not all(c.isalnum() or c in "._/-" for c in branch):
            return _failure("repository branch is invalid", "INVALID_BRANCH")
        work = tempfile.TemporaryDirectory(prefix="securehub-semgrep-")
        source_path = work.name
        proxy = os.getenv("SCANNER_EGRESS_PROXY_URL", "http://scanner-egress-proxy:3128").rstrip("/")
        proxy_parts = urllib.parse.urlsplit(proxy)
        proxy_url = urllib.parse.urlunsplit(
            (proxy_parts.scheme, f"securehub:{urllib.parse.quote(egress_credential, safe='')}@{proxy_parts.netloc}", "", "", "")
        )
        clone_env = scanner_process_environment()
        for name in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy"):
            clone_env[name] = proxy_url
        # A caller-provided no_proxy value must not create a direct egress path.
        clone_env["NO_PROXY"] = ""
        clone_env["no_proxy"] = ""
        try:
            code, stdout, stderr, was_cancelled, timed_out = run_process(
                ["git", "clone", "--depth", "1", "--single-branch", "--branch", branch, "--", repo_url, source_path],
                cancelled,
                timeout_seconds=120,
                env=clone_env,
            )
        except Exception:
            work.cleanup()
            raise
        if was_cancelled:
            work.cleanup()
            return ({"outcome": "CANCELLED", "scanner": "semgrep", "parserVersion": "2", "findings": []},
                    {"tool": "git", "outcome": "CANCELLED", "returnCode": code})
        if timed_out or code != 0:
            work.cleanup()
            return _failure("repository clone failed", "REPOSITORY_CLONE_FAILED", {
                "tool": "git", "outcome": "FAILED", "returnCode": code,
                "stderr": redact_scanner_secret(stderr, egress_credential)[-8000:],
                "stdout": redact_scanner_secret(stdout, egress_credential)[-2000:],
                "timedOut": timed_out,
            })

    try:
        code, stdout, stderr, was_cancelled, timed_out = run_process(
            ["semgrep", "scan", "--config", "/rules", "--json", "--metrics=off", source_path],
            cancelled,
            timeout_seconds=int(os.getenv("SEMGREP_TIMEOUT_SECONDS", "300")),
        )
        if was_cancelled:
            return ({"outcome": "CANCELLED", "scanner": "semgrep", "parserVersion": "2", "findings": []},
                    {"tool": "semgrep", "outcome": "CANCELLED", "returnCode": code})
        try:
            raw = json.loads(stdout or "{}")
            if not isinstance(raw, dict):
                raise ValueError("Semgrep report root must be a JSON object")
        except (json.JSONDecodeError, ValueError) as exc:
            return _failure("Semgrep returned invalid JSON", "INVALID_SCANNER_REPORT", {
                "tool": "semgrep", "returnCode": code, "stdout": stdout[-20000:],
                "stderr": stderr[-8000:], "timedOut": timed_out, "parseError": str(exc),
            })

        errors = raw.get("errors") if isinstance(raw.get("errors"), list) else []
        results = raw.get("results") if isinstance(raw.get("results"), list) else []
        warnings, has_errors = _split_semgrep_errors(errors)
        outcome = _scan_outcome(timed_out, has_errors, code)
        findings = []
        for finding in results[:10000]:
            if not isinstance(finding, dict):
                continue
            extra = finding.get("extra") if isinstance(finding.get("extra"), dict) else {}
            metadata = extra.get("metadata") if isinstance(extra.get("metadata"), dict) else {}
            start = finding.get("start") if isinstance(finding.get("start"), dict) else {}
            findings.append({
                "ruleId": str(finding.get("check_id") or "unknown"),
                "title": str(extra.get("message") or "Semgrep finding"),
                "severity": str(extra.get("severity") or "INFO").upper(),
                "location": f"{_relative_location(str(finding.get('path', '')), source_path)}:{start.get('line', '')}".rstrip(":"),
                "evidence": {
                    "lines": str(extra.get("lines") or "")[:4000],
                    "cwe": metadata.get("cwe", []), "owasp": metadata.get("owasp", []),
                    "references": metadata.get("references", []), "confidence": metadata.get("confidence"),
                    "impact": metadata.get("impact"), "likelihood": metadata.get("likelihood"),
                },
            })
        normalized = {
            "outcome": outcome, "scanner": "semgrep", "parserVersion": "2", "findings": findings,
            "error": "Semgrep timed out" if timed_out else ("Semgrep reported scan errors" if has_errors else None),
            "failureCode": "SCANNER_TIMEOUT" if timed_out else ("SCANNER_ERRORS" if has_errors else None),
        }
        if outcome == "SUCCEEDED" and warnings["count"]:
            normalized["warnings"] = warnings
        if work:
            work.cleanup()
        return normalized, raw
    except Exception:
        if work:
            work.cleanup()
        raise


if __name__ == "__main__":
    serve_health("SAST", run_scan)

