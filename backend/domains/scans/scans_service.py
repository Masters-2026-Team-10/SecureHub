"""Scans domain helpers owned by the Scans service."""

from __future__ import annotations

import json
import logging
import os
import re
import threading
import uuid
from typing import Any

import httpx
from fastapi import HTTPException

from backend.shared.securehub.config import get_settings
from backend.shared.securehub.database import connect
from backend.domains.scans.schemas import ScanProfileIn, TelegramScanIn
from backend.shared.securehub.scanners import scanner_registry as load_scanner_registry
from backend.shared.securehub.security import actor as resolve_actor
from backend.shared.securehub.security import membership as require_membership
from backend.shared.securehub.validation import is_local_dast_fixture as allow_local_dast_fixture
from backend.shared.securehub.validation import next_schedule as calculate_next_schedule
from backend.shared.securehub.validation import validate_scan_target_url
from backend.domains.scans.orchestration import enqueue_scan

logger = logging.getLogger(__name__)
db = connect


def scanner_warnings(value: Any) -> dict[str, int] | None:
    """Return the validated coverage-warning summary stored with a scanner result."""

    if not isinstance(value, dict):
        return None

    def count(key: str) -> int:
        item = value.get(key)
        return item if isinstance(item, int) and not isinstance(item, bool) and item >= 0 else 0

    total = count("count")
    if not total:
        return None
    return {
        "count": total,
        "syntax": count("syntax"),
        "timeouts": count("timeouts"),
        "other": count("other"),
    }


class ScanRuntime:
    """Own the profile scheduler; scan execution is delegated to RabbitMQ workers."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._scheduler_thread: threading.Thread | None = None

    def start(self) -> None:
        """Start the scheduler once for the lifetime of this service process."""

        with self._lock:
            if self._scheduler_thread and self._scheduler_thread.is_alive():
                return
            self._stop_event.clear()
            self._scheduler_thread = threading.Thread(
                target=scan_scheduler,
                args=(self._stop_event,),
                name="securehub-scan-scheduler",
                daemon=True,
            )
            self._scheduler_thread.start()

    def stop(self) -> None:
        """Stop the profile scheduler during service shutdown."""

        with self._lock:
            self._stop_event.set()
            scheduler = self._scheduler_thread
        if scheduler:
            scheduler.join()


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


def scan_profile_json(profile: Any) -> dict[str, Any]:
    """Map a scan-profile database row to the public response shape."""

    return {
        "id": profile.id,
        "scanType": profile.scan_type,
        "name": profile.name,
        "repositoryId": profile.repository_id,
        "targetUrl": profile.target_url,
        "frequency": profile.frequency,
        "scheduleHour": profile.schedule_hour,
        "scheduleDay": profile.schedule_day,
        "enabled": profile.enabled,
        "authorizationConfirmed": profile.authorization_confirmed,
        "nextRunAt": profile.next_run_at,
        "updatedAt": profile.updated_at,
        "repositoryName": profile.repository_name,
    }


def validate_scan_profile(
    project: str,
    payload: ScanProfileIn,
) -> tuple[uuid.UUID | None, str | None]:
    """Validate scanner availability and the target represented by a profile."""

    scanner = scanner_registry().get(payload.scan_type)
    if not scanner:
        raise HTTPException(400, "scan type is not registered by the administrator")
    if payload.scan_type not in {"SAST", "DAST"}:
        raise HTTPException(400, "no RabbitMQ worker queue is configured for this scan type")
    if not os.getenv("RABBITMQ_URL"):
        raise HTTPException(503, "scanner queue is not configured")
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
    """Atomically enqueue a scan request from a saved profile."""

    with db() as connection:
        profile = connection.execute(
            "select p.scan_type,p.repository_id,p.target_url,r.clone_url,r.default_branch "
            "from scan_profiles p left join repositories r on r.id=p.repository_id "
            "where p.id=%s and p.project_id=%s for update of p",
            (profile_id, project),
        ).fetchone()
        if not profile:
            raise HTTPException(404, "scan configuration not found")

        scan_type, repository_id, target_url, clone_url, branch = (
            profile.scan_type, profile.repository_id, profile.target_url,
            profile.clone_url, profile.default_branch,
        )
        scanner = scanner_registry().get(scan_type)
        if not scanner or scan_type not in {"SAST", "DAST"}:
            raise HTTPException(400, "scan type is no longer registered")
        target = str(repository_id) if scanner["targetKind"] == "repository" else target_url
        snapshot = (
            {"targetKind": "repository", "repoUrl": clone_url, "branch": branch or "main", "path": "/fixtures/source"}
            if scanner["targetKind"] == "repository"
            else {"targetKind": "url", "target": target}
        )
        return enqueue_scan(connection, project, scan_type, target, snapshot, source_profile_id=profile_id)


def delete_scan_profile(project: str, profile_id: str, user: Any) -> dict[str, int]:
    """Delete a profile and cancel active work that originated from it."""

    try:
        profile_uuid = uuid.UUID(profile_id)
    except ValueError as exc:
        raise HTTPException(404, "scan configuration not found") from exc

    with db() as connection:
        profile = connection.execute(
            "select id from scan_profiles where id=%s and project_id=%s for update",
            (profile_uuid, project),
        ).fetchone()
        if not profile:
            raise HTTPException(404, "scan configuration not found")

        scans = connection.execute(
            "select s.id,s.status,j.state from scan_requests s "
            "join scan_jobs j on j.scan_id=s.id "
            "where s.source_profile_id=%s and s.project_id=%s "
            "and s.status not in ('SUCCEEDED','INCOMPLETE','FAILED','CANCELLED','PROCESSING_RESULTS') "
            "for update of s,j",
            (profile_uuid, project),
        ).fetchall()
        cancelled = 0
        cancellation_requested = 0
        for scan in scans:
            scan_id, state = scan.id, scan.state
            if state in {"QUEUED", "RETRY_WAIT"}:
                connection.execute(
                    "update scan_jobs set state='CANCELLED',cancel_requested_at=coalesce(cancel_requested_at,now()),updated_at=now() where scan_id=%s",
                    (scan_id,),
                )
                connection.execute(
                    "update scan_requests set status='CANCELLED',completed_at=now() where id=%s",
                    (scan_id,),
                )
                cancelled += 1
            else:
                connection.execute(
                    "update scan_jobs set state='CANCELLATION_REQUESTED',cancel_requested_at=coalesce(cancel_requested_at,now()),updated_at=now() where scan_id=%s",
                    (scan_id,),
                )
                connection.execute(
                    "update scan_requests set status='CANCELLATION_REQUESTED' where id=%s",
                    (scan_id,),
                )
                cancellation_requested += 1

        connection.execute("delete from scan_profiles where id=%s and project_id=%s", (profile_uuid, project))
        connection.execute(
            "insert into audit_logs(project_id,actor_id,action,resource_type,resource_id,metadata) "
            "values(%s,%s,'SCAN_PROFILE_DELETED','scan_profile',%s,%s::jsonb)",
            (
                project,
                user.id if user else None,
                str(profile_uuid),
                json.dumps({"cancelled": cancelled, "cancellationRequested": cancellation_requested}),
            ),
        )
    return {"cancelled": cancelled, "cancellationRequested": cancellation_requested}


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
        if not member or member.role not in ("EDITOR", "OWNER"):
            raise HTTPException(403, "current project membership does not permit this action")
        existing = connection.execute(
            "select id,default_branch from repositories "
            "where project_id=%s and clone_url=%s and approved=true",
            (project, payload.repository_url),
        ).fetchone()
        if existing:
            repository_id, branch = existing.id, existing.default_branch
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
        scan_id = enqueue_scan(
            connection,
            project,
            "SAST",
            str(repository_id),
            {"targetKind": "repository", "repoUrl": payload.repository_url, "branch": branch, "path": "/fixtures/source"},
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
        service_url = os.getenv("AI_SERVICE_URL", "http://platform:8000")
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
                (project, requester.id, str(exc)[:500], f"/scans/{scan_id}"),
            )


def scan_scheduler(stop_event: threading.Event) -> None:
    """Durably enqueue due profiles and advance their schedule in one transaction."""

    while not stop_event.is_set():
        try:
            with db() as connection:
                profiles = connection.execute(
                    "select p.id,p.project_id,p.frequency,p.schedule_hour,p.schedule_day,p.scan_type,"
                    "p.repository_id,p.target_url,r.clone_url,r.default_branch "
                    "from scan_profiles p left join repositories r on r.id=p.repository_id "
                    "where p.enabled=true and p.frequency<>'MANUAL' and p.next_run_at<=now() "
                    "order by p.next_run_at limit 10 for update of p skip locked"
                ).fetchall()
                for profile in profiles:
                    (profile_id, project, frequency, hour, day, scan_type, repository_id,
                     target_url, clone_url, branch) = (
                        profile.id, profile.project_id, profile.frequency, profile.schedule_hour,
                        profile.schedule_day, profile.scan_type, profile.repository_id,
                        profile.target_url, profile.clone_url, profile.default_branch,
                    )
                    scanner = scanner_registry().get(scan_type)
                    if not scanner or scan_type not in {"SAST", "DAST"}:
                        connection.execute(
                            "update scan_profiles set next_run_at=%s,updated_at=now() where id=%s",
                            (calculate_next_schedule(frequency, hour, day), profile_id),
                        )
                        logger.warning(
                            "scan profile has no configured worker; skipped this schedule",
                            extra={"scan_type": str(scan_type)},
                        )
                        continue
                    target = str(repository_id) if scanner["targetKind"] == "repository" else target_url
                    snapshot = (
                        {"targetKind": "repository", "repoUrl": clone_url, "branch": branch or "main", "path": "/fixtures/source"}
                        if scanner["targetKind"] == "repository"
                        else {"targetKind": "url", "target": target_url}
                    )
                    enqueue_scan(connection, project, scan_type, target, snapshot, source_profile_id=profile_id)
                    connection.execute(
                        "update scan_profiles set next_run_at=%s,updated_at=now() where id=%s",
                        (calculate_next_schedule(frequency, hour, day), profile_id),
                    )
        except Exception as exc:
            logger.warning("scan profile scheduler error", extra={"error_type": type(exc).__name__})
        stop_event.wait(30)


def start_scans_runtime() -> None:
    """Start Scans-owned background work once for the service process."""

    scan_runtime.start()


def stop_scans_runtime() -> None:
    """Stop and join Scans-owned background work during service shutdown."""

    scan_runtime.stop()
