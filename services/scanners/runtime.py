"""RabbitMQ scanner worker loop shared by the SAST and DAST containers."""

from __future__ import annotations

import base64
import json
import logging
import os
import shutil
import signal
import socket
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Callable

from scanner_telemetry import configure_telemetry, job_duration, job_span, jobs_in_flight
from securehub_messaging import open_connection

logger = logging.getLogger("securehub.scanner")


def redact_scanner_secret(value: str, credential: str | None) -> str:
    """Remove an attempt credential from scanner output before it is persisted."""

    if not credential:
        return value
    encoded_basic = base64.b64encode(f"securehub:{credential}".encode()).decode("ascii")
    for secret in (credential, urllib.parse.quote(credential, safe=""), encoded_basic):
        if secret:
            value = value.replace(secret, "[REDACTED]")
    return value


def cleanup_stale_workspaces(root: str, prefix: str) -> None:
    """Remove per-attempt scratch directories left by a forcibly stopped worker."""

    try:
        entries = list(os.scandir(root))
    except OSError:
        return
    for entry in entries:
        if not entry.name.startswith(prefix):
            continue
        try:
            if entry.is_symlink():
                os.unlink(entry.path)
            elif entry.is_dir(follow_symlinks=False):
                shutil.rmtree(entry.path, ignore_errors=True)
        except OSError:
            logger.warning("could not remove stale scanner workspace")


def scanner_process_environment() -> dict[str, str]:
    """Return an inherited environment with worker-only credentials removed."""

    result = os.environ.copy()
    for name in (
        "INTERNAL_TOKEN",
        "SCANNER_SAST_CLAIM_TOKEN",
        "SCANNER_DAST_CLAIM_TOKEN",
        "SCANNER_EGRESS_SECRET",
        "RABBITMQ_URL",
        "RABBITMQ_PASSWORD",
        "RABBITMQ_SAST_PASSWORD",
        "RABBITMQ_DAST_PASSWORD",
        "DATABASE_URL",
        "POSTGRES_PASSWORD",
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "ALL_PROXY",
        "NO_PROXY",
        "http_proxy",
        "https_proxy",
        "all_proxy",
        "no_proxy",
    ):
        result.pop(name, None)
    return result


def _post_json(
    url: str,
    payload: dict[str, Any],
    timeout: int = 20,
    trace_headers: dict[str, str] | None = None,
    credential: str | None = None,
) -> dict[str, Any]:
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    headers = {**(trace_headers or {}), "Content-Type": "application/json"}
    if not credential:
        raise RuntimeError("scanner API credential is required")
    token = credential
    headers["Authorization"] = "Bearer " + token
    request = urllib.request.Request(url, data=body, headers=headers, method="POST")
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read())


def _scan_service_url() -> str:
    return os.getenv("SCAN_SERVICE_URL", "http://scans:8000").rstrip("/")


def run_process(
    command: list[str],
    cancel_event: threading.Event,
    *,
    timeout_seconds: int,
    cwd: str | None = None,
    env: dict[str, str] | None = None,
) -> tuple[int, str, str, bool, bool]:
    """Run a scanner process group with cancellation and a hard local timeout."""

    process = subprocess.Popen(
        command,
        cwd=cwd,
        env={**scanner_process_environment(), **(env or {})},
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        start_new_session=True,
    )
    deadline = time.monotonic() + timeout_seconds
    cancelled = False
    timed_out = False
    while True:
        try:
            stdout, stderr = process.communicate(timeout=1)
            return process.returncode, stdout, stderr, cancelled, timed_out
        except subprocess.TimeoutExpired:
            if cancel_event.is_set():
                cancelled = True
            elif time.monotonic() >= deadline:
                timed_out = True
            else:
                continue
            try:
                os.killpg(process.pid, signal.SIGTERM)
                process.wait(timeout=5)
            except (ProcessLookupError, subprocess.TimeoutExpired):
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            stdout, stderr = process.communicate()
            return process.returncode, stdout, stderr, cancelled, timed_out


def _process_delivery(
    body: bytes,
    scanner_type: str,
    run_scan: Callable[[dict[str, Any], threading.Event, str | None], tuple[dict[str, Any], dict[str, Any]]],
    headers: dict[str, Any] | None = None,
) -> bool:
    """Trace and time one job; return whether the delivery was handled."""

    event = json.loads(body)
    attributes = {"scan_type": scanner_type}
    started = time.monotonic()
    outcome = "ERROR"
    jobs_in_flight.add(1, attributes)
    try:
        with job_span(scanner_type, headers, event) as (span, trace_headers):
            handled, outcome = _run_job(event, scanner_type, run_scan, trace_headers)
            span.set_attribute("securehub.outcome", outcome)
            return handled
    finally:
        jobs_in_flight.add(-1, attributes)
        job_duration.record(time.monotonic() - started, {**attributes, "outcome": outcome})


def _run_job(
    event: dict[str, Any],
    scanner_type: str,
    run_scan: Callable[[dict[str, Any], threading.Event, str | None], tuple[dict[str, Any], dict[str, Any]]],
    trace_headers: dict[str, str],
) -> tuple[bool, str]:
    """Claim, run, heartbeat, and submit one job; return (handled, outcome)."""

    job_id = str(event["jobId"])
    base_url = _scan_service_url()
    try:
        claim = _post_json(
            f"{base_url}/api/internal/scanner-jobs/{job_id}/claim",
            {"workerId": f"{socket.gethostname()}:{os.getpid()}:{uuid.uuid4()}", "scanType": scanner_type},
            trace_headers=trace_headers,
            credential=os.environ[f"SCANNER_{scanner_type}_CLAIM_TOKEN"],
        )
    except urllib.error.HTTPError as exc:
        if exc.code in {404, 409}:
            return True, "NOT_CLAIMED"
        raise

    egress_credential = str(claim.get("egressCredential") or "")
    if not egress_credential:
        raise RuntimeError("scanner claim did not include an attempt credential")

    cancel_event = threading.Event()
    hard_deadline_event = threading.Event()
    stop_heartbeat = threading.Event()
    heartbeat_period = max(2, int(claim.get("leaseSeconds", 60)) // 3)

    def renew_lease() -> None:
        errors = 0
        while not stop_heartbeat.wait(heartbeat_period):
            try:
                state = _post_json(
                    f"{base_url}/api/internal/scanner-jobs/{job_id}/heartbeat",
                    {"attemptId": claim["attemptId"], "fencingToken": claim["fencingToken"]},
                    trace_headers=trace_headers,
                    credential=egress_credential,
                )
                errors = 0
                if state.get("deadlineExceeded"):
                    hard_deadline_event.set()
                    cancel_event.set()
                    return
                if state.get("cancellationRequested") or not state.get("active"):
                    cancel_event.set()
                    return
            except Exception:
                errors += 1
                if errors >= 2:
                    cancel_event.set()
                    return

    heartbeat_thread = threading.Thread(target=renew_lease, name="scan-lease-heartbeat", daemon=True)
    heartbeat_thread.start()
    try:
        normalized, raw_report = run_scan(
            claim.get("targetSnapshot") or {}, cancel_event, egress_credential
        )
    except Exception as exc:
        safe_error = redact_scanner_secret(str(exc), egress_credential)
        normalized = {"outcome": "FAILED", "scanner": scanner_type.lower(), "parserVersion": "v1", "findings": [], "error": safe_error[:1000]}
        raw_report = {"scanner": scanner_type.lower(), "outcome": "FAILED", "error": safe_error[:2000]}
    finally:
        stop_heartbeat.set()
        heartbeat_thread.join(timeout=2)

    outcome = str(normalized.get("outcome", "FAILED")).upper()
    if hard_deadline_event.is_set():
        outcome = "FAILED"
        normalized = {
            **normalized,
            "outcome": outcome,
            "findings": [],
            "error": "scan hard deadline expired",
            "failureCode": "HARD_DEADLINE_EXCEEDED",
        }
        raw_report = {**raw_report, "securehubExecution": {"hardDeadlineExceeded": True}}
    elif cancel_event.is_set() and outcome not in {"CANCELLED", "FAILED"}:
        outcome = "CANCELLED"
        normalized = {**normalized, "outcome": outcome, "findings": []}
    result_payload = {
        "attemptId": claim["attemptId"],
        "fencingToken": claim["fencingToken"],
        "outcome": outcome,
        "normalizedResult": normalized,
        "rawReport": raw_report,
        "failureCode": normalized.get("failureCode"),
    }
    try:
        _post_json(
            f"{base_url}/api/internal/scanner-jobs/{job_id}/result",
            result_payload,
            timeout=90,
            trace_headers=trace_headers,
            credential=egress_credential,
        )
        return True, outcome
    except urllib.error.HTTPError as exc:
        if exc.code in {404, 409}:
            return True, outcome
        raise


def consume(scanner_type: str, run_scan: Callable[..., tuple[dict[str, Any], dict[str, Any]]]) -> None:
    """Consume one scanner queue with manual acknowledgement and prefetch one."""

    routing = "scanner.sast.v1" if scanner_type == "SAST" else "scanner.dast.v1"
    queue = "securehub.scanner.sast" if scanner_type == "SAST" else "securehub.scanner.dast"
    while True:
        try:
            connection = open_connection()
            channel = connection.channel()
            channel.basic_qos(prefetch_count=1)

            def on_message(ch, method, properties, body):
                def work() -> None:
                    try:
                        ack = _process_delivery(body, scanner_type, run_scan, properties.headers)
                    except Exception as exc:
                        logger.warning(
                            "scanner delivery error; message requeued",
                            extra={"scan_type": scanner_type, "error_type": type(exc).__name__},
                        )
                        ack = False
                    if ack:
                        callback = lambda: ch.basic_ack(method.delivery_tag)
                    else:
                        callback = lambda: ch.basic_nack(method.delivery_tag, requeue=True)
                    connection.add_callback_threadsafe(callback)

                threading.Thread(target=work, name=f"{scanner_type.lower()}-job", daemon=True).start()

            channel.basic_consume(queue=queue, on_message_callback=on_message)
            logger.info("scanner worker consuming", extra={"scan_type": scanner_type, "routing_key": routing})
            channel.start_consuming()
        except Exception as exc:
            logger.warning(
                "scanner worker reconnecting", extra={"scan_type": scanner_type, "error_type": type(exc).__name__}
            )
            time.sleep(3)


def serve_health(scanner_type: str, run_scan: Callable[..., tuple[dict[str, Any], dict[str, Any]]]) -> None:
    """Run the worker queue consumer beside a small HTTP health endpoint."""

    configure_telemetry(f"{scanner_type.lower()}-worker")
    if scanner_type.upper() == "SAST":
        cleanup_stale_workspaces(tempfile.gettempdir(), "securehub-semgrep-")
    elif scanner_type.upper() == "DAST":
        cleanup_stale_workspaces("/zap/wrk", "securehub-zap-")
    threading.Thread(
        target=consume,
        args=(scanner_type, run_scan),
        name=f"{scanner_type.lower()}-consumer",
        daemon=True,
    ).start()

    class HealthHandler(BaseHTTPRequestHandler):
        def do_GET(self):
            data = json.dumps({"status": "ok", "scanner": scanner_type.lower(), "contract": "v1"}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, format: str, *args: Any) -> None:
            return

    ThreadingHTTPServer(("0.0.0.0", int(os.getenv("PORT", "8000"))), HealthHandler).serve_forever()

