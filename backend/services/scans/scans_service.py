"""Scans domain helpers owned by the Scans service."""

from __future__ import annotations

import json
import os
import re
import threading
import time
import uuid
from typing import Any

import httpx
from fastapi import HTTPException

from securehub.config import get_settings
from securehub.database import connect
from securehub.models import ScanProfileIn, TelegramScanIn
from securehub.scanners import scanner_registry as load_scanner_registry
from securehub.security import actor as resolve_actor
from securehub.security import membership as require_membership
from securehub.validation import is_local_dast_fixture as allow_local_dast_fixture
from securehub.validation import next_schedule as calculate_next_schedule
from securehub.validation import validate_scan_target_url


db = connect


class ScanRuntime:
    """Own the Scans service scheduler and in-process scan jobs."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._scheduler_thread: threading.Thread | None = None
        self._jobs: set[threading.Thread] = set()
        self._stopping = False

    @property
    def stop_event(self) -> threading.Event:
        """Return the event shared by the scheduler and owned jobs."""

        return self._stop_event

    def start(self) -> None:
        """Start the scheduler once for the lifetime of this service process."""

        with self._lock:
            if self._scheduler_thread and self._scheduler_thread.is_alive():
                return
            self._stopping = False
            self._stop_event.clear()
            self._scheduler_thread = threading.Thread(
                target=scan_scheduler,
                args=(self._stop_event,),
                name="securehub-scan-scheduler",
                daemon=True,
            )
            self._scheduler_thread.start()

    def submit(self, target: Any, *args: Any) -> None:
        """Track and start one scan job unless shutdown has begun."""

        with self._lock:
            if self._stopping:
                raise RuntimeError("Scans service is shutting down")
            job: threading.Thread

            def run() -> None:
                try:
                    target(*args)
                finally:
                    with self._lock:
                        self._jobs.discard(job)

            job = threading.Thread(
                target=run,
                name="securehub-scan-job",
                daemon=True,
            )
            self._jobs.add(job)
            job.start()

    def stop(self) -> None:
        """Stop new work and join the scheduler and all active scan jobs."""

        with self._lock:
            self._stopping = True
            self._stop_event.set()
            scheduler = self._scheduler_thread
            jobs = list(self._jobs)
        if scheduler:
            scheduler.join()
        for job in jobs:
            job.join()


scan_runtime = ScanRuntime()


def scanner_registry() -> dict[str, dict[str, Any]]:
    """Load the configured scanner registry for this process."""

    return load_scanner_registry()


def actor(credential: str | None) -> Any:
    """Resolve a request credential using shared authentication policy."""

    settings = get_settings()
    return resolve_actor(
        credential,
        db,
        settings.auth_provider,
        settings.demo_auth_enabled,
    )


def membership(
    project: str,
    credential: str | None,
    write: bool = False,
    owner: bool = False,
) -> tuple[Any, str]:
    """Require project membership and return the actor and role."""

    return require_membership(project, credential, db, actor, write, owner)


def is_local_dast_fixture(value: str) -> bool:
    """Return whether a target is the exact local DAST fixture."""

    return allow_local_dast_fixture(value)


def scan_profile_json(row: Any) -> dict[str, Any]:
    """Map a scan-profile database row to the public response shape."""

    return {
        "id": row[0],
        "scanType": row[1],
        "name": row[2],
        "repositoryId": row[3],
        "targetUrl": row[4],
        "frequency": row[5],
        "scheduleHour": row[6],
        "scheduleDay": row[7],
        "enabled": row[8],
        "authorizationConfirmed": row[9],
        "nextRunAt": row[10],
        "updatedAt": row[11],
        "repositoryName": row[12],
    }


def validate_scan_profile(
    project: str,
    payload: ScanProfileIn,
) -> tuple[uuid.UUID | None, str | None]:
    """Validate scanner availability and the target represented by a profile."""

    scanner = scanner_registry().get(payload.scan_type)
    if not scanner:
        raise HTTPException(400, "scan type is not registered by the administrator")
    if not os.getenv(scanner["workerUrlEnv"]):
        raise HTTPException(503, f"{payload.scan_type} worker is not configured")
    if scanner["targetKind"] == "repository":
        if not payload.repository_id:
            raise HTTPException(400, "select a connected Git repository")
        try:
            repository_id = uuid.UUID(payload.repository_id)
        except ValueError as exc:
            raise HTTPException(400, "invalid repository ID") from exc
        with db() as connection:
            repository = connection.execute(
                "select 1 from repositories where id=%s and project_id=%s and approved=true",
                (repository_id, project),
            ).fetchone()
        if not repository:
            raise HTTPException(404, "approved repository not found")
        return repository_id, None
    if not payload.authorization_confirmed:
        raise HTTPException(400, "confirm that you own or are authorized to test this website")
    if not payload.target_url:
        raise HTTPException(400, "enter the website URL to scan")
    return None, validate_scan_target_url(payload.target_url)


def profile_next(payload: ScanProfileIn) -> Any:
    """Calculate the next run for an enabled profile."""

    if not payload.enabled:
        return None
    return calculate_next_schedule(
        payload.frequency,
        payload.schedule_hour,
        payload.schedule_day,
    )


def queue_profile_scan(project: str, profile_id: str) -> uuid.UUID:
    """Create and dispatch a scan request from a saved profile."""

    with db() as connection:
        profile = connection.execute(
            "select p.scan_type,p.repository_id,p.target_url,r.clone_url,r.default_branch "
            "from scan_profiles p left join repositories r on r.id=p.repository_id "
            "where p.id=%s and p.project_id=%s",
            (profile_id, project),
        ).fetchone()
    if not profile:
        raise HTTPException(404, "scan configuration not found")

    scan_type, repository_id, target_url, clone_url, branch = profile
    scanner = scanner_registry().get(scan_type)
    if not scanner:
        raise HTTPException(400, "scan type is no longer registered")
    target = str(repository_id) if scanner["targetKind"] == "repository" else target_url
    scan_id = uuid.uuid4()
    with db() as connection:
        connection.execute(
            "insert into scan_requests(id,project_id,target_type,target,status) "
            "values(%s,%s,%s,%s,'QUEUED')",
            (scan_id, project, scan_type, target),
        )
    scan_runtime.submit(
        execute_scan,
        scan_id,
        project,
        scan_type,
        target,
        clone_url,
        branch or "main",
        scan_runtime.stop_event,
    )
    return scan_id


def queue_telegram_repository_scan(project: str, payload: TelegramScanIn) -> dict[str, Any]:
    """Queue a repository scan requested by the authenticated Telegram service."""

    try:
        user_id = uuid.UUID(payload.user_id)
    except ValueError as exc:
        raise HTTPException(403, "Telegram user is not authorized for this project") from exc
    if not re.fullmatch(r"[A-Za-z0-9._/-]+", payload.branch):
        raise HTTPException(400, "invalid repository branch")
    with db() as connection:
        member = connection.execute(
            "select role from project_members where project_id=%s and user_id=%s",
            (project, user_id),
        ).fetchone()
        if not member or member[0] not in ("EDITOR", "OWNER"):
            raise HTTPException(403, "current project membership does not permit this action")
        existing = connection.execute(
            "select id,default_branch from repositories "
            "where project_id=%s and clone_url=%s and approved=true",
            (project, payload.repository_url),
        ).fetchone()
        if existing:
            repository_id, branch = existing
        else:
            repository_id = uuid.uuid4()
            connection.execute(
                "insert into repositories "
                "(id,project_id,name,clone_url,default_branch,created_by) "
                "values(%s,%s,%s,%s,%s,%s)",
                (
                    repository_id,
                    project,
                    payload.repository_url.rsplit("/", 1)[-1].removesuffix(".git"),
                    payload.repository_url,
                    payload.branch,
                    user_id,
                ),
            )
        scan_id = uuid.uuid4()
        connection.execute(
            "insert into scan_requests(id,project_id,target_type,target,status) "
            "values(%s,%s,'SAST',%s,'QUEUED')",
            (scan_id, project, repository_id),
        )
    scan_runtime.submit(
        execute_scan,
        scan_id,
        project,
        "SAST",
        str(repository_id),
        payload.repository_url,
        branch,
        scan_runtime.stop_event,
    )
    return {"requestId": scan_id, "status": "QUEUED"}


def _trigger_ai_analysis(project: str, scan_id: uuid.UUID, findings_present: bool) -> None:
    """Request advisory AI analysis after a successful scan."""

    if not findings_present or os.getenv("AI_AUTO_ANALYZE", "true").lower() != "true":
        return
    with db() as connection:
        requester = connection.execute(
            "select u.id,u.email,u.display_name from project_members m "
            "join users u on u.id=m.user_id where m.project_id=%s "
            "order by case m.role when 'OWNER' then 0 else 1 end limit 1",
            (project,),
        ).fetchone()
    if not requester:
        return
    try:
        service_url = os.getenv("AI_SERVICE_URL", "http://ai-analysis:8000")
        response = httpx.post(
            service_url.rstrip("/") + f"/api/internal/ai/projects/{project}/scans/{scan_id}",
            headers={"Authorization": "Bearer " + os.environ["INTERNAL_TOKEN"]},
            timeout=390,
        )
        response.raise_for_status()
    except Exception as exc:
        with db() as connection:
            connection.execute(
                "insert into notifications(project_id,user_id,kind,title,body,link) "
                "values(%s,%s,'AI_ANALYSIS_FAILED','AI analysis failed',%s,%s)",
                (project, requester[0], str(exc)[:500], f"/scans/{scan_id}"),
            )


def execute_scan(
    scan_id: uuid.UUID,
    project: str,
    target_type: str,
    target: str,
    repo_url: str | None = None,
    branch: str = "main",
    stop_event: threading.Event | None = None,
) -> None:
    """Dispatch one bounded scanner job and persist its normalized result."""

    scanner = scanner_registry().get(target_type)
    worker = os.getenv(scanner.get("workerUrlEnv", "")) if scanner else None
    if not worker:
        with db() as connection:
            connection.execute(
                "update scan_requests set status='FAILED',completed_at=now() where id=%s",
                (scan_id,),
            )
        return

    payload = (
        {"repoUrl": repo_url, "branch": branch}
        if repo_url
        else {"path": "/fixtures/source"}
    ) if scanner["targetKind"] == "repository" else {"target": target}
    try:
        with db() as connection:
            connection.execute(
                "update scan_requests set status='RUNNING' where id=%s",
                (scan_id,),
            )
        response = None
        for attempt in range(5):
            if stop_event and stop_event.is_set():
                raise RuntimeError("Scans service is shutting down")
            try:
                response = httpx.post(
                    worker,
                    json=payload,
                    headers={"Authorization": "Bearer " + os.environ["INTERNAL_TOKEN"]},
                    timeout=360,
                )
                break
            except (httpx.ConnectError, httpx.ConnectTimeout):
                if attempt == 4 or (stop_event and stop_event.is_set()):
                    raise
                time.sleep(2 * (attempt + 1))
        if response is None:
            raise RuntimeError("scanner request did not return a response")
        response.raise_for_status()
        result = response.json()
        outcome = result.get("outcome", "FAILED")
        status = "SUCCEEDED" if outcome == "SUCCEEDED" else (
            "INCOMPLETE" if outcome == "INCOMPLETE" else "FAILED"
        )
        failure_reason = (
            None if status != "FAILED" else str(result.get("error") or "scanner reported a failed outcome")[:1000]
        )
        findings = result.get("findings", [])
        with db() as connection:
            for finding in findings[:10000]:
                connection.execute(
                    "insert into findings(project_id,scan_id,scanner,rule_id,title,severity,location,evidence) "
                    "values(%s,%s,%s,%s,%s,%s,%s,%s) "
                    "on conflict(scan_id,scanner,rule_id,location) do nothing",
                    (
                        project,
                        scan_id,
                        result.get("scanner", target_type.lower()),
                        str(finding.get("ruleId", "unknown")),
                        str(finding.get("title", "Untitled"))[:500],
                        str(finding.get("severity", "INFO")).upper(),
                        str(finding.get("location", ""))[:1000],
                        json.dumps(finding.get("evidence", {})),
                    ),
                )
            connection.execute(
                "update scan_requests set status=%s,completed_at=now(),failure_reason=%s where id=%s",
                (status, failure_reason, scan_id),
            )
            connection.execute(
                "insert into notifications(project_id,user_id,kind,title,body,link) "
                "select m.project_id,m.user_id,'SCAN_COMPLETED',%s,%s,%s from project_members m "
                "left join notification_preferences p on p.project_id=m.project_id and p.user_id=m.user_id "
                "where m.project_id=%s and coalesce(p.in_app,true)=true",
                (
                    f"{target_type} scan {status.lower()}",
                    f"Scanner returned {len(findings)} finding(s).",
                    f"/scans/{scan_id}",
                    project,
                ),
            )
        _trigger_ai_analysis(project, scan_id, bool(findings) and status == "SUCCEEDED")
    except Exception as exc:
        detail = str(exc)
        if isinstance(exc, httpx.HTTPStatusError):
            try:
                detail = f"worker returned HTTP {exc.response.status_code}: {exc.response.text[:500]}"
            except Exception:
                pass
        with db() as connection:
            connection.execute(
                "update scan_requests set status='FAILED',completed_at=now(),failure_reason=%s where id=%s",
                (detail[:1000], scan_id),
            )
            connection.execute(
                "insert into notifications(project_id,user_id,kind,title,body,link) "
                "select project_id,user_id,'SCAN_FAILED','Scan failed',%s,%s "
                "from project_members where project_id=%s",
                (str(exc)[:500], f"/scans/{scan_id}", project),
            )


def scan_scheduler(stop_event: threading.Event) -> None:
    """Dispatch due scheduled profiles until the Scans service stops."""

    while not stop_event.is_set():
        try:
            with db() as connection:
                rows = connection.execute(
                    "select id,project_id,frequency,schedule_hour,schedule_day "
                    "from scan_profiles where enabled=true and frequency<>'MANUAL' "
                    "and next_run_at<=now() order by next_run_at "
                    "for update skip locked limit 10"
                ).fetchall()
                for profile_id, project, frequency, hour, day in rows:
                    connection.execute(
                        "update scan_profiles set next_run_at=%s,updated_at=now() where id=%s",
                        (calculate_next_schedule(frequency, hour, day), profile_id),
                    )
            for profile_id, project, _, _, _ in rows:
                if stop_event.is_set():
                    break
                try:
                    queue_profile_scan(project, profile_id)
                except Exception:
                    pass
        except Exception:
            pass
        stop_event.wait(30)


def start_scans_runtime() -> None:
    """Start Scans-owned background work once for the service process."""

    scan_runtime.start()


def stop_scans_runtime() -> None:
    """Stop and join Scans-owned background work during service shutdown."""

    scan_runtime.stop()
