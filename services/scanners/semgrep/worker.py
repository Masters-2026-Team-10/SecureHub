"""Semgrep worker entrypoint for the durable scanner queue."""

from __future__ import annotations

import json
import os
import tempfile
import threading
import urllib.parse
from typing import Any

from runtime import run_process, serve_health


def _failure(message: str, code: str, raw: dict[str, Any] | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    report = raw or {"tool": "semgrep", "error": message}
    return (
        {"outcome": "FAILED", "scanner": "semgrep", "parserVersion": "2", "findings": [], "error": message, "failureCode": code},
        report,
    )


def run_scan(snapshot: dict[str, Any], cancelled: threading.Event) -> tuple[dict[str, Any], dict[str, Any]]:
    """Clone only approved public GitHub sources and return raw plus normalized output."""

    source_path = str(snapshot.get("path") or "/fixtures/source")
    work: tempfile.TemporaryDirectory[str] | None = None
    if snapshot.get("repoUrl"):
        repo_url = str(snapshot["repoUrl"])
        parsed = urllib.parse.urlparse(repo_url)
        if parsed.scheme != "https" or parsed.hostname not in {"github.com", "www.github.com"} or not parsed.path.endswith(".git"):
            return _failure("repository clone URL is not authorized", "REPOSITORY_NOT_AUTHORIZED")
        branch = str(snapshot.get("branch") or "main")
        if not branch or len(branch) > 200 or not all(c.isalnum() or c in "._/-" for c in branch):
            return _failure("repository branch is invalid", "INVALID_BRANCH")
        work = tempfile.TemporaryDirectory(prefix="securehub-semgrep-")
        source_path = work.name
        code, stdout, stderr, was_cancelled, timed_out = run_process(
            ["git", "clone", "--depth", "1", "--single-branch", "--branch", branch, "--", repo_url, source_path],
            cancelled,
            timeout_seconds=120,
        )
        if was_cancelled:
            work.cleanup()
            return ({"outcome": "CANCELLED", "scanner": "semgrep", "parserVersion": "2", "findings": []},
                    {"tool": "git", "outcome": "CANCELLED", "returnCode": code})
        if timed_out or code != 0:
            work.cleanup()
            return _failure("repository clone failed", "REPOSITORY_CLONE_FAILED", {
                "tool": "git", "outcome": "FAILED", "returnCode": code,
                "stderr": stderr[-8000:], "stdout": stdout[-2000:], "timedOut": timed_out,
            })

    try:
        code, stdout, stderr, was_cancelled, timed_out = run_process(
            ["semgrep", "scan", "--config", "/rules/rules.yml", "--json", "--metrics=off", source_path],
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
        outcome = "FAILED" if timed_out else ("INCOMPLETE" if errors else ("SUCCEEDED" if code in (0, 1) else "FAILED"))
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
                "location": f"{finding.get('path', '')}:{start.get('line', '')}".rstrip(":"),
                "evidence": {
                    "lines": str(extra.get("lines") or "")[:4000],
                    "cwe": metadata.get("cwe", []), "owasp": metadata.get("owasp", []),
                    "references": metadata.get("references", []), "confidence": metadata.get("confidence"),
                    "impact": metadata.get("impact"), "likelihood": metadata.get("likelihood"),
                },
            })
        normalized = {
            "outcome": outcome, "scanner": "semgrep", "parserVersion": "2", "findings": findings,
            "error": "Semgrep timed out" if timed_out else ("Semgrep reported scan errors" if errors else None),
            "failureCode": "SCANNER_TIMEOUT" if timed_out else ("SCANNER_ERRORS" if errors else None),
        }
        if work:
            work.cleanup()
        return normalized, raw
    except Exception:
        if work:
            work.cleanup()
        raise


if __name__ == "__main__":
    serve_health("SAST", run_scan)

