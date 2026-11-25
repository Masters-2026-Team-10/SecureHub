"""Telegram domain logic owned by the Telegram service."""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import secrets
import threading
import uuid
from typing import Any

import httpx
from fastapi import HTTPException

from backend.shared.securehub.config import get_settings
from backend.shared.securehub.database import connect
from backend.shared.securehub.security import actor as resolve_actor
from backend.shared.securehub.security import membership as require_membership

logger = logging.getLogger(__name__)
db = connect


class TelegramRuntime:
    """Own Telegram webhook setup, polling, and delivery processing."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._worker_thread: threading.Thread | None = None

    def start(self) -> None:
        """Configure Telegram and start one worker when the bot is enabled."""

        if not os.getenv("TELEGRAM_BOT_TOKEN"):
            return
        with self._lock:
            if self._worker_thread and self._worker_thread.is_alive():
                return
            self._stop_event.clear()
            initialize_telegram()
            self._worker_thread = threading.Thread(
                target=telegram_worker,
                args=(self._stop_event,),
                name="securehub-telegram-worker",
                daemon=True,
            )
            self._worker_thread.start()

    def stop(self) -> None:
        """Signal and join Telegram polling and delivery processing."""

        with self._lock:
            self._stop_event.set()
            worker = self._worker_thread
        if worker:
            worker.join()


telegram_runtime = TelegramRuntime()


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


def telegram_call(method: str, payload: dict[str, Any] | None = None) -> Any:
    """Call the Telegram Bot API with a bounded request timeout."""

    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN is not configured")
    response = httpx.post(
        f"https://api.telegram.org/bot{token}/{method}",
        json=payload or {},
        timeout=30,
    )
    response.raise_for_status()
    body = response.json()
    if not body.get("ok"):
        raise RuntimeError(str(body.get("description", "Telegram API request failed")))
    return body.get("result")


def telegram_send(chat_id: Any, text: str) -> Any:
    """Send a bounded text message through the Telegram adapter."""

    return telegram_call(
        "sendMessage",
        {"chat_id": chat_id, "text": text[:4000], "disable_web_page_preview": True},
    )


def project_status(project: str, credential: str | None) -> dict[str, Any]:
    """Return the user's Telegram connection status for a project."""

    user, _ = membership(project, credential)
    with db() as connection:
        link = connection.execute(
            "select username,linked_at from telegram_connections where user_id=%s",
            (user.id,),
        ).fetchone()
    return {
        "configured": bool(os.getenv("TELEGRAM_BOT_TOKEN")),
        "connected": bool(link),
        "username": link.username if link else None,
        "linkedAt": link.linked_at if link else None,
    }


def create_link(project: str, credential: str | None) -> dict[str, Any]:
    """Create a short-lived Telegram linking URL for an authenticated user."""

    user, _ = membership(project, credential)
    if not os.getenv("TELEGRAM_BOT_TOKEN"):
        raise HTTPException(503, "Telegram bot is not configured by the administrator")
    bot_username = os.getenv("TELEGRAM_BOT_USERNAME")
    if not bot_username:
        try:
            bot_username = telegram_call("getMe").get("username")
        except Exception as exc:
            raise HTTPException(502, "Telegram bot credentials could not be verified") from exc
    raw = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw.encode()).hexdigest()
    with db() as connection:
        connection.execute(
            "delete from telegram_link_tokens where user_id=%s or expires_at<=now()",
            (user.id,),
        )
        connection.execute(
            "insert into telegram_link_tokens(token_hash,user_id,expires_at) "
            "values(%s,%s,now()+interval '10 minutes')",
            (token_hash, user.id),
        )
    return {"url": f"https://t.me/{bot_username}?start={raw}", "expiresInSeconds": 600}


def disconnect(project: str, credential: str | None) -> None:
    """Disconnect the authenticated user's Telegram account."""

    user, _ = membership(project, credential)
    with db() as connection:
        connection.execute("delete from telegram_connections where user_id=%s", (user.id,))
        connection.execute(
            "update notification_preferences set telegram=false where user_id=%s",
            (user.id,),
        )


def telegram_project_role(user_id: Any, project_id: Any, required: str = "VIEWER") -> str | None:
    """Return the user's project role when it meets the required level."""

    ranks = {"VIEWER": 1, "EDITOR": 2, "OWNER": 3}
    try:
        normalized_project = str(uuid.UUID(str(project_id)))
    except (TypeError, ValueError):
        return None
    with db() as connection:
        member = connection.execute(
            "select role from project_members where project_id=%s and user_id=%s",
            (normalized_project, user_id),
        ).fetchone()
    if not member or ranks.get(member.role, 0) < ranks[required]:
        return None
    return member.role


def telegram_projects(user_id: Any) -> list[Any]:
    """Return projects visible to a Telegram-linked user."""

    with db() as connection:
        return connection.execute(
            "select p.id,p.name,m.role from project_members m "
            "join projects p on p.id=m.project_id where m.user_id=%s order by p.name",
            (user_id,),
        ).fetchall()


def telegram_project_from_text(user_id: Any, text: str, required: str = "VIEWER") -> Any:
    """Resolve an explicitly mentioned or remembered accessible project."""

    projects = telegram_projects(user_id)
    lowered = text.lower()
    mentioned = [
        project
        for project in projects
        if project.name.lower() in lowered or str(project.id).lower() in lowered
    ]
    if len(mentioned) == 1 and telegram_project_role(user_id, mentioned[0].id, required):
        with db() as connection:
            connection.execute(
                "update telegram_connections set current_project_id=%s where user_id=%s",
                (mentioned[0].id, user_id),
            )
        return mentioned[0]
    with db() as connection:
        current = connection.execute(
            "select current_project_id from telegram_connections where user_id=%s",
            (user_id,),
        ).fetchone()
    if current and current.current_project_id:
        remembered = next(
            (project for project in projects if project.id == current.current_project_id), None
        )
        if remembered and telegram_project_role(user_id, remembered.id, required):
            return remembered
    if len(projects) == 1 and telegram_project_role(user_id, projects[0].id, required):
    if len(projects) == 1 and telegram_project_role(user_id, projects[0].id, required):
        return projects[0]
    return None


def telegram_latest_scan(user_id: Any, project_id: Any = None) -> Any:
    """Return the latest scan within the user's accessible scope."""

    with db() as connection:
        if project_id:
            return connection.execute(
                "select s.id,p.name,s.target_type,s.target,s.status,s.created_at,"
                "s.completed_at,s.failure_reason,count(f.id) as finding_count from scan_requests s "
                "join projects p on p.id=s.project_id left join findings f on f.scan_id=s.id "
                "where s.project_id=%s group by s.id,p.name order by s.created_at desc limit 1",
                (project_id,),
            ).fetchone()
        return connection.execute(
            "select s.id,p.name,s.target_type,s.target,s.status,s.created_at,"
            "s.completed_at,s.failure_reason,count(f.id) as finding_count from scan_requests s "
            "join projects p on p.id=s.project_id join project_members m on m.project_id=p.id "
            "left join findings f on f.scan_id=s.id where m.user_id=%s "
            "group by s.id,p.name order by s.created_at desc limit 1",
            (user_id,),
        ).fetchone()


def telegram_scan_summary(scan: Any, detailed: bool = False) -> str:
    """Render a bounded latest-scan summary for Telegram."""

    if not scan:
        return "I couldn't find a scan you can access yet. You can ask me to start a code scan for a public GitHub repository."
    name = scan.name
    kind = scan.target_type
    status = scan.status
    created = scan.created_at
    failure = scan.failure_reason
    count = scan.finding_count
    message = (
        f"The latest scan for {name} is a {kind} scan. It is {status.lower()} and found "
        f"{count} finding(s).\nStarted: {created:%d %b %Y, %H:%M}."
    )
    if failure:
        message += f"\nIt failed because: {failure}"
    if detailed and count:
        with db() as connection:
            findings = connection.execute(
                "select severity,title,location,review_state from findings "
                "where scan_id=%s order by severity,title limit 10",
                (scan.id,),
            ).fetchall()
        message += "\n\nFindings:\n" + "\n".join(
            f"• {finding.severity} — {finding.title}\n  {finding.location or 'Location unavailable'} · {finding.review_state.replace('_', ' ').lower()}"
            for finding in findings
        )
    elif detailed and status == "SUCCEEDED":
        message += "\n\nNo security findings were reported by this scan."
    return message


def telegram_scan_history_summary(user_id: Any, project: Any = None) -> str:
    """Render bounded scan history and risk counts for an accessible scope."""

    project_id = project.id if project else None
    with db() as connection:
        if project_id:
            scans = connection.execute(
                "select s.id,s.target_type,s.status,s.created_at,s.failure_reason,count(f.id) as finding_count "
                "from scan_requests s left join findings f on f.scan_id=s.id where s.project_id=%s "
                "group by s.id order by s.created_at desc limit 20",
                (project_id,),
            ).fetchall()
            finding_counts = connection.execute(
                "select count(*) filter(where severity in ('CRITICAL','HIGH','ERROR')) as high_priority,"
                "count(*) as total,count(*) filter(where review_state='NEEDS_REVIEW') as needs_review "
                "from findings where project_id=%s",
                (project_id,),
            ).fetchone()
            important = connection.execute(
                "select severity,title,location,review_state from findings where project_id=%s "
                "and severity in ('CRITICAL','HIGH','ERROR') order by id desc limit 5",
                (project_id,),
            ).fetchall()
        else:
            scans = connection.execute(
                "select s.id,s.target_type,s.status,s.created_at,s.failure_reason,count(f.id) as finding_count "
                "from scan_requests s join project_members m on m.project_id=s.project_id "
                "left join findings f on f.scan_id=s.id where m.user_id=%s "
                "group by s.id order by s.created_at desc limit 20",
                (user_id,),
            ).fetchall()
            finding_counts = connection.execute(
                "select count(*) filter(where f.severity in ('CRITICAL','HIGH','ERROR')) as high_priority,"
                "count(*) as total,count(*) filter(where f.review_state='NEEDS_REVIEW') as needs_review from findings f "
                "join project_members m on m.project_id=f.project_id where m.user_id=%s",
                (user_id,),
            ).fetchone()
            important = connection.execute(
                "select f.severity,f.title,f.location,f.review_state from findings f "
                "join project_members m on m.project_id=f.project_id where m.user_id=%s "
                "and f.severity in ('CRITICAL','HIGH','ERROR') order by f.id desc limit 5",
                (user_id,),
            ).fetchall()
    scope = project.name if project else "your accessible projects"
    if not scans:
        return f"I couldn't find any scans for {scope}."
    failed = [scan for scan in scans if scan.status in ("FAILED", "INCOMPLETE")]
    running = [scan for scan in scans if scan.status in ("QUEUED", "RUNNING")]
    high, total, needs_review = finding_counts.high_priority, finding_counts.total, finding_counts.needs_review
    answer = (
        f"I checked the last {len(scans)} scan(s) for {scope}.\n\n• {len(failed)} failed or incomplete\n"
        f"• {len(running)} still running or queued\n• {total} security finding(s) in total\n"
        f"• {high} high-priority or error-level finding(s)\n• {needs_review} still need review"
    )
    if failed:
        answer += "\n\nScan errors:\n" + "\n".join(
            f"• {scan.target_type} on {scan.created_at:%d %b, %H:%M}: "
            f"{(scan.failure_reason or 'The scanner did not provide a reason')[:300]}"
            for scan in failed[:5]
        )
    if important:
        answer += "\n\nImportant security findings:\n" + "\n".join(
            f"• {finding.severity} — {finding.title}\n  {finding.location or 'Location unavailable'} · "
            f"{finding.review_state.replace('_', ' ').lower()}"
            for finding in important
        )
    if not failed and not important:
        answer += "\n\nNo scan failures or high-priority findings were found in this history."
    return answer


def _internal_post(service_url_env: str, path: str, payload: dict[str, Any], timeout: float) -> Any:
    """Call an authenticated internal service endpoint without exposing credentials."""

    token = os.getenv("INTERNAL_TOKEN")
    if not token:
        raise RuntimeError("internal service credential is not configured")
    default_urls = {
        "AI_SERVICE_URL": "http://ai-analysis:8000",
        "SCANS_SERVICE_URL": "http://scans:8000",
    }
    base_url = os.getenv(service_url_env, default_urls.get(service_url_env, ""))
    if not base_url:
        raise RuntimeError(f"{service_url_env} is not configured")
    response = httpx.post(
        base_url.rstrip("/") + path,
        json=payload,
        headers={"Authorization": "Bearer " + token},
        timeout=timeout,
    )
    response.raise_for_status()
    return response.json()


def telegram_ai_answer(user_id: Any, question: str, project: Any = None) -> str:
    """Request a bounded answer from the AI service using accessible scan evidence."""

    scan = telegram_latest_scan(user_id, project.id if project else None)
    if not scan:
        return telegram_scan_summary(None)
    with db() as connection:
        findings = connection.execute(
            "select id,severity,title,location,review_state,evidence from findings "
            "where scan_id=%s order by severity,title limit 20",
            (scan.id,),
        ).fetchall()
    context = {
        "project": scan.name,
        "scan": {
            "id": str(scan.id),
            "type": scan.target_type,
            "target": scan.target,
            "status": scan.status,
            "findingCount": scan.finding_count,
            "failureReason": scan.failure_reason,
        },
        "findings": [
            {
                "id": str(finding.id),
                "severity": finding.severity,
                "title": finding.title,
                "location": finding.location,
                "reviewState": finding.review_state,
                "evidence": finding.evidence,
            }
            for finding in findings
        ],
    }
    project_id = project.id if project else None
    if not project_id:
        with db() as connection:
            project_id = connection.execute(
                "select project_id from scan_requests where id=%s",
                (scan.id,),
            ).fetchone().project_id
    try:
        result = _internal_post(
            "AI_SERVICE_URL",
            f"/api/internal/ai/projects/{project_id}/telegram-chat",
            {"user_id": str(user_id), "question": question, "context": context},
            90,
        )
        return result["answer"]
    except Exception:
        return telegram_scan_summary(scan, True) + "\n\nThe AI explanation is temporarily unavailable, but the scan details above are current."


def telegram_start_repository_scan(user_id: Any, text: str) -> str | None:
    """Validate and queue a public GitHub repository scan through Scans."""

    match = re.search(
        r"https://(?:www\.)?github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+(?:\.git)?",
        text,
        re.I,
    )
    if not match:
        return None
    project = telegram_project_from_text(user_id, text, "EDITOR")
    if not project:
        names = ", ".join(project.name for project in telegram_projects(user_id))
        return "Which project should I use? Please include its name in your message. Your projects are: " + (names or "none")
    url = match.group(0).rstrip(".,)")
    if not url.endswith(".git"):
        url += ".git"
    name = url.rsplit("/", 1)[-1][:-4]
    branch_match = re.search(r"\bbranch\s+([A-Za-z0-9._/-]+)", text, re.I)
    branch = branch_match.group(1) if branch_match else "main"
    _internal_post(
        "SCANS_SERVICE_URL",
        f"/api/internal/scans/projects/{project.id}/telegram",
        {"user_id": str(user_id), "repository_url": url, "branch": branch},
        30,
    )
    return f"Done — I connected {name} to {project.name} and queued a code security scan on the {branch} branch. I'll send the result when it finishes. You can also ask “show me the latest scan”."


CONNECTED_WELCOME = (
    "You're connected to SecureHub. You can talk to me normally — for example, "
    "“show my latest scan”, “explain the findings”, or "
    "“scan https://github.com/owner/repo in Project Name”. "
    "Use /help to see more examples."
)
INVALID_LINK_MESSAGE = (
    "This SecureHub linking link is invalid or expired. Generate a new link in SecureHub Settings."
)
UNLINKED_MESSAGE = (
    "This Telegram account is not linked. Sign in to SecureHub and use Settings → Connect Telegram."
)


def _chat_user_id(connection: Any, chat_id: Any) -> Any | None:
    """Return the SecureHub user id linked to a Telegram chat, if any."""

    link = connection.execute(
        "select user_id from telegram_connections where chat_id=%s",
        (chat_id,),
    ).fetchone()
    return link.user_id if link else None


def _link_chat(
    connection: Any,
    user_id: Any,
    chat_id: Any,
    telegram_user_id: Any,
    username: Any,
) -> None:
    """Replace any prior Telegram mapping and link this chat to the user."""

    connection.execute(
        "delete from telegram_connections where chat_id=%s or user_id=%s",
        (chat_id, user_id),
    )
    connection.execute(
        "insert into telegram_connections(user_id,chat_id,telegram_user_id,username) "
        "values(%s,%s,%s,%s)",
        (user_id, chat_id, telegram_user_id, username),
    )


def telegram_process(update: dict[str, Any]) -> None:
    """Process one Telegram update after validating its linked account."""

    message = (update or {}).get("message") or {}
    chat = message.get("chat") or {}
    sender = message.get("from") or {}
    chat_id = chat.get("id")
    text = (message.get("text") or "").strip()
    if not chat_id or not text:
        return
    command = text.split()[0].split("@", 1)[0].lower() if text.startswith("/") else ""
    argument = text.partition(" ")[2].strip()
    if command == "/start" and argument:
        token_hash = hashlib.sha256(argument.encode()).hexdigest()
        with db() as connection:
            token = connection.execute(
                "select user_id, used_at from telegram_link_tokens where token_hash=%s "
                "and expires_at>now() for update",
                (token_hash,),
            ).fetchone()
            if not token:
                # Already-linked chats should not see a scary expired-link error when
                # Telegram redelivers an old /start payload after a successful link.
                if _chat_user_id(connection, chat_id) is not None:
                    telegram_send(chat_id, CONNECTED_WELCOME)
                else:
                    telegram_send(chat_id, INVALID_LINK_MESSAGE)
                return
            user_id, used_at = token.user_id, token.used_at
            linked_user_id = _chat_user_id(connection, chat_id)
            if used_at is not None:
                # Idempotent redelivery after a successful link (worker restart, etc.).
                telegram_send(
                    chat_id,
                    CONNECTED_WELCOME if linked_user_id is not None else INVALID_LINK_MESSAGE,
                )
                return
            _link_chat(
                connection,
                user_id,
                chat_id,
                sender.get("id", chat_id),
                sender.get("username"),
            )
            connection.execute(
                "update telegram_link_tokens set used_at=now() where token_hash=%s",
                (token_hash,),
            )
        telegram_send(chat_id, CONNECTED_WELCOME)
        return
    with db() as connection:
        connection_row = connection.execute(
            "select user_id from telegram_connections where chat_id=%s",
            (chat_id,),
        ).fetchone()
    if not connection_row:
        telegram_send(chat_id, UNLINKED_MESSAGE)
        return
    user_id = connection_row.user_id
    if command == "/start":
        telegram_send(chat_id, CONNECTED_WELCOME)
        return
    if command == "/stop":
        with db() as connection:
            connection.execute("delete from telegram_connections where user_id=%s", (user_id,))
        telegram_send(chat_id, "SecureHub has been disconnected from this Telegram chat.")
        return
    if command == "/projects":
        projects = telegram_projects(user_id)
        telegram_send(chat_id, "Your SecureHub projects:\n" + ("\n".join(f"• {project.name} ({project.role.lower()})" for project in projects) or "No projects are assigned."))
        return
    if command == "/scans":
        project_id = argument or None
        if project_id and not telegram_project_role(user_id, project_id, "VIEWER"):
            telegram_send(chat_id, "Access denied. You do not have permission to view that project, or the project ID is invalid.")
            return
        with db() as connection:
            if project_id:
                scans = connection.execute(
                    "select p.name,s.target_type,s.status,s.created_at from scan_requests s "
                    "join projects p on p.id=s.project_id where s.project_id=%s "
                    "order by s.created_at desc limit 10",
                    (project_id,),
                ).fetchall()
            else:
                scans = connection.execute(
                    "select p.name,s.target_type,s.status,s.created_at from scan_requests s "
                    "join projects p on p.id=s.project_id join project_members m on m.project_id=s.project_id "
                    "where m.user_id=%s order by s.created_at desc limit 10",
                    (user_id,),
                ).fetchall()
        telegram_send(chat_id, "Recent SecureHub scans:\n" + ("\n".join(f"• {scan.name} — {scan.target_type} {scan.status}" for scan in scans) or "No scans are available."))
        return
    if command == "/help":
        telegram_send(chat_id, "You can talk to me normally. Try:\n• Show me my latest scan\n• Explain the findings in Local Repository Testing\n• Is the last finding likely a false positive?\n• How should I fix the latest findings?\n• Scan https://github.com/owner/repo in Project Name\n\nI check your project access every time. Starting scans and adding repositories requires Editor or Owner access.\n\nCommands: /projects, /scans, /help, /stop")
        return
    scan_request = telegram_start_repository_scan(user_id, text) if re.search(r"github\.com/", text, re.I) and re.search(r"\b(scan|analyse|analyze|check|test)\b", text, re.I) else None
    if scan_request:
        telegram_send(chat_id, scan_request)
        return
    project = telegram_project_from_text(user_id, text)
    lowered = text.lower()
    if re.search(r"\bscan(s|ned|ning)?\b", lowered) and any(keyword in lowered for keyword in ("past", "previous", "history", "any", "error", "failed", "failure", "all scan", "check the")):
        telegram_send(chat_id, telegram_scan_history_summary(user_id, project))
        return
    if any(keyword in lowered for keyword in ("latest scan", "last scan", "last run", "scan result", "detailed scan", "show results")):
        telegram_send(chat_id, telegram_scan_summary(telegram_latest_scan(user_id, project.id if project else None), True))
        return
    if any(keyword in lowered for keyword in ("finding", "false positive", "remediation", "fix", "risk", "explain", "summary", "security")):
        telegram_send(chat_id, telegram_ai_answer(user_id, text, project))
        return
    if any(keyword in lowered for keyword in ("hello", "hi", "hey", "what can you do")):
        telegram_send(chat_id, "Hi! I can show and explain scan results, discuss findings and fixes, check possible false positives, and start code scans for public GitHub repositories you are allowed to manage. What would you like to know?")
        return
    telegram_send(chat_id, "I can help with that, but I need a little more detail. Try “show me the latest scan”, “explain the latest findings”, or “scan https://github.com/owner/repo in Project Name”.")


def telegram_worker(stop_event: threading.Event | None = None) -> None:
    """Poll Telegram and deliver pending notifications with bounded retries."""

    stop_event = stop_event or threading.Event()
    offset = 0
    while not stop_event.is_set():
        try:
            if os.getenv("TELEGRAM_MODE", "polling") == "polling":
                updates = telegram_call(
                    "getUpdates",
                    {"offset": offset, "timeout": 20, "allowed_updates": ["message"]},
                )
                for update in updates:
                    if stop_event.is_set():
                        break
                    offset = max(offset, int(update.get("update_id", 0)) + 1)
                    telegram_process(update)
            if stop_event.is_set():
                break
            delivery = None
            with db() as connection:
                connection.execute(
                    "update telegram_deliveries d set status='FAILED',attempts=5,"
                    "last_error='project access revoked' from notifications n where n.id=d.notification_id "
                    "and d.status in ('PENDING','FAILED') and not exists(select 1 from project_members m "
                    "where m.project_id=n.project_id and m.user_id=d.user_id)"
                )
                delivery = connection.execute(
                    "select d.id,tc.chat_id,n.title,n.body,n.link from telegram_deliveries d "
                    "join telegram_connections tc on tc.user_id=d.user_id join notifications n on n.id=d.notification_id "
                    "join project_members m on m.project_id=n.project_id and m.user_id=d.user_id "
                    "where d.status in ('PENDING','FAILED') and d.next_attempt_at<=now() and d.attempts<5 "
                    "order by d.created_at for update of d skip locked limit 1"
                ).fetchone()
                if delivery:
                    connection.execute(
                        "update telegram_deliveries set status='SENDING',attempts=attempts+1 where id=%s",
                        (delivery.id,),
                    )
            if delivery:
                link = (os.getenv("PUBLIC_URL", "").rstrip("/") + (delivery.link or "")) if delivery.link else ""
                try:
                    sent = telegram_send(
                        delivery.chat_id,
                        f"SecureHub\n\n{delivery.title}\n{delivery.body}" + (f"\n\nOpen: {link}" if link else ""),
                    )
                    with db() as connection:
                        connection.execute(
                            "update telegram_deliveries set status='SENT',telegram_message_id=%s,"
                            "sent_at=now(),last_error=null where id=%s",
                            (sent.get("message_id"), delivery.id),
                        )
                except Exception as exc:
                    with db() as connection:
                        connection.execute(
                            "update telegram_deliveries set status='FAILED',last_error=%s,"
                            "next_attempt_at=now()+make_interval(secs => least(300,power(2,attempts)::int*5)) "
                            "where id=%s",
                            (str(exc)[:500], delivery.id),
                        )
            if os.getenv("TELEGRAM_MODE", "polling") != "polling" or not delivery:
                stop_event.wait(2)
        except Exception as exc:
            # Bot API errors can embed the token-bearing URL, so only the type is logged.
            logger.warning("telegram worker error", extra={"error_type": type(exc).__name__})
            stop_event.wait(5)


def handle_webhook(payload: dict[str, Any], credential: str | None) -> None:
    """Validate the configured Telegram webhook secret and process the update."""

    expected = os.getenv("TELEGRAM_WEBHOOK_SECRET")
    if (
        os.getenv("TELEGRAM_MODE", "polling") != "webhook"
        or not expected
        or not secrets.compare_digest(credential or "", expected)
    ):
        raise HTTPException(403, "invalid Telegram webhook")
    telegram_process(payload)


def initialize_telegram() -> None:
    """Configure Telegram's webhook for the Telegram service runtime."""

    if not os.getenv("TELEGRAM_BOT_TOKEN"):
        return
    mode = os.getenv("TELEGRAM_MODE", "polling")
    if mode == "webhook":
        secret = os.getenv("TELEGRAM_WEBHOOK_SECRET")
        if not secret:
            raise RuntimeError("TELEGRAM_WEBHOOK_SECRET is required in webhook mode")
        telegram_call(
            "setWebhook",
            {
                "url": os.getenv("PUBLIC_URL", "").rstrip("/") + "/api/v1/telegram/webhook",
                "secret_token": secret,
                "allowed_updates": ["message"],
            },
        )
    else:
        telegram_call("deleteWebhook", {"drop_pending_updates": False})


def start_telegram_runtime() -> None:
    """Start Telegram-owned background work once for the service process."""

    telegram_runtime.start()


def stop_telegram_runtime() -> None:
    """Stop and join Telegram-owned background work during service shutdown."""

    telegram_runtime.stop()
