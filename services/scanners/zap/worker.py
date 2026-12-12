"""ZAP worker entrypoint for the durable scanner queue."""

from __future__ import annotations

import ipaddress
import json
import os
import shutil
import socket
import tempfile
import threading
import urllib.parse
from typing import Any

from runtime import logger, redact_scanner_secret, run_process, serve_health


def authorized_target(target: str) -> bool:
    """Allow the exact local fixture or public HTTPS destinations only."""

    parsed = urllib.parse.urlparse(target)
    if target == "http://vulnerable-web:3000":
        return True
    host = parsed.hostname
    if parsed.scheme != "https" or not host or parsed.username or parsed.password or parsed.port not in (None, 443) or parsed.fragment:
        return False
    try:
        addresses = {item[4][0] for item in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)}
    except socket.gaierror:
        return False
    return bool(addresses) and all(ipaddress.ip_address(address).is_global for address in addresses)


def _failure(message: str, code: str, report: dict[str, Any] | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    return (
        {"outcome": "FAILED", "scanner": "zap", "parserVersion": "2", "findings": [], "error": message, "failureCode": code},
        report or {"tool": "zap", "outcome": "FAILED", "error": message},
    )


def run_scan(
    snapshot: dict[str, Any],
    cancelled: threading.Event,
    egress_credential: str | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Run a baseline scan with an isolated report directory for this attempt."""

    target = str(snapshot.get("target") or "")
    if not authorized_target(target):
        return _failure("target is not authorized for DAST", "TARGET_NOT_AUTHORIZED")
    local_fixture = target == "http://vulnerable-web:3000"
    if not local_fixture and not egress_credential:
        return _failure("scanner attempt credential is unavailable", "SCANNER_CREDENTIAL_MISSING")

    # zap-baseline.py resolves -J under /zap/wrk in Docker, regardless of cwd.
    zap_work_root = "/zap/wrk"
    os.makedirs(zap_work_root, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="securehub-zap-", dir=zap_work_root) as work:
        # Keep ZAP's user config (which contains the attempt-scoped proxy
        # password) inside the workspace that is wiped when this scan ends.
        zap_home = os.path.join(work, "home")
        os.makedirs(zap_home)
        bundled_plugins = "/home/zap/.ZAP/plugin"
        if os.path.isdir(bundled_plugins):
            shutil.copytree(
                bundled_plugins,
                os.path.join(zap_home, ".ZAP", "plugin"),
                dirs_exist_ok=True,
            )
        report_path = os.path.join(work, "report.json")
        report_name = os.path.relpath(report_path, zap_work_root)
        command = ["/zap/zap-baseline.py", "-t", target, "-J", report_name, "-I", "-m", "1"]
        debug_enabled = os.getenv("ZAP_DEBUG", "").strip().lower() in {"1", "true", "yes", "on"}
        if debug_enabled:
            command.append("-d")
        zap_options = ["-silent"]
        if not local_fixture:
            proxy = os.getenv("SCANNER_EGRESS_PROXY_HOST", "scanner-egress-proxy")
            port = int(os.getenv("SCANNER_EGRESS_PROXY_PORT", "3128"))
            # ZAP's own proxy-chain settings are required; Java does not
            # consistently honor HTTP_PROXY environment variables.
            zap_options.extend([
                "-config connection.proxyChain.enabled=true",
                f"-config connection.proxyChain.hostName={proxy}",
                f"-config connection.proxyChain.port={port}",
                "-config connection.proxyChain.userName=securehub",
                f"-config connection.proxyChain.password={egress_credential}",
                "-config connection.proxyChain.authEnabled=true",
            ])
        command.extend(["-z", " ".join(zap_options)])
        code, stdout, stderr, was_cancelled, timed_out = run_process(
            command,
            cancelled,
            timeout_seconds=int(os.getenv("ZAP_TIMEOUT_SECONDS", "240")),
            cwd=work,
            env={"HOME": zap_home, "JAVA_TOOL_OPTIONS": f"-Duser.home={zap_home}"},
        )
        stdout = redact_scanner_secret(stdout, egress_credential)
        stderr = redact_scanner_secret(stderr, egress_credential)
        if debug_enabled:
            logger.info(
                "ZAP debug output captured; return_code=%s timed_out=%s\nstdout tail:\n%s\nstderr tail:\n%s",
                code,
                timed_out,
                stdout[-6000:] or "[empty]",
                stderr[-4000:] or "[empty]",
                extra={"outcome": "TIMED_OUT" if timed_out else "COMPLETED"},
            )
        if was_cancelled:
            return (
                {"outcome": "CANCELLED", "scanner": "zap", "parserVersion": "2", "findings": []},
                {"tool": "zap", "outcome": "CANCELLED", "returnCode": code},
            )
        try:
            with open(report_path, "r", encoding="utf-8") as report_file:
                raw = json.load(report_file)
            if not isinstance(raw, dict):
                raise ValueError("ZAP report root must be a JSON object")
        except (OSError, json.JSONDecodeError, ValueError) as exc:
            return _failure("ZAP report was missing or invalid", "INVALID_SCANNER_REPORT", {
                "tool": "zap", "returnCode": code, "timedOut": timed_out,
                "stdout": stdout[-12000:], "stderr": stderr[-8000:], "parseError": str(exc),
            })

        sites = raw.get("site") if isinstance(raw.get("site"), list) else []
        alerts = [
            alert
            for site in sites if isinstance(site, dict)
            for alert in (site.get("alerts") if isinstance(site.get("alerts"), list) else [])
            if isinstance(alert, dict)
        ]
        findings = []
        for alert in alerts[:10000]:
            risk = str(alert.get("riskdesc") or "INFO").split(" ", 1)[0].upper()
            severity = risk if risk in {"INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"} else "INFO"
            findings.append({
                "ruleId": str(alert.get("pluginid") or "unknown"),
                "title": str(alert.get("name") or "ZAP alert"),
                "severity": severity,
                "location": target,
                "evidence": {
                    "description": str(alert.get("desc") or "")[:4000],
                    "solution": str(alert.get("solution") or "")[:4000],
                    "reference": str(alert.get("reference") or "")[:4000],
                    "confidence": alert.get("confidence"),
                    "cweId": str(alert.get("cweid")) if alert.get("cweid") not in (None, "", "0", 0) else None,
                    "wascId": str(alert.get("wascid")) if alert.get("wascid") not in (None, "", "0", 0) else None,
                    "instances": len(alert.get("instances", [])) if isinstance(alert.get("instances"), list) else 0,
                },
            })
        outcome = "FAILED" if timed_out or code not in (0, 1, 2) else "SUCCEEDED"
        normalized = {
            "outcome": outcome, "scanner": "zap", "parserVersion": "2", "findings": findings,
            "error": "ZAP scan timed out" if timed_out else ("ZAP exited with an error" if code not in (0, 1, 2) else None),
            "failureCode": "SCANNER_TIMEOUT" if timed_out else ("SCANNER_EXIT_ERROR" if code not in (0, 1, 2) else None),
        }
        return normalized, raw


if __name__ == "__main__":
    serve_health("DAST", run_scan)

