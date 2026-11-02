"""Findings domain helpers owned by the Findings service."""

from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import HTTPException

from backend.shared.securehub.ai_client import guardrails as get_ai_guardrails
from backend.shared.securehub.ai_client import provider_details as get_ai_provider_details
from backend.shared.securehub.config import get_settings
from backend.shared.securehub.database import connect
from backend.domains.findings.schemas import CommentIn, FindingUpdateIn
from backend.shared.securehub.security import actor as resolve_actor
from backend.shared.securehub.security import membership as require_membership


db = connect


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


def audit(
    project: str,
    user: Any,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    """Persist a project audit event for a finding mutation."""

    with db() as connection:
        connection.execute(
            "insert into audit_logs(project_id,actor_id,action,resource_type,resource_id,metadata) "
            "values(%s,%s,%s,%s,%s,%s)",
            (
                project,
                user[0] if user else None,
                action,
                resource_type,
                str(resource_id) if resource_id else None,
                json.dumps(metadata or {}),
            ),
        )


def list_findings(
    project: str,
    credential: str | None,
    severity: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[dict[str, Any]]:
    """Return bounded, project-scoped findings."""

    membership(project, credential)
    bounded_limit = min(max(limit, 1), 100)
    query = (
        "select id,scan_id,scanner,rule_id,title,severity,location,review_state,assignee,evidence "
        "from findings where project_id=%s"
    )
    args: list[Any] = [project]
    if severity:
        query += " and severity=%s"
        args.append(severity.upper())
    query += " order by severity,id limit %s offset %s"
    args.extend((bounded_limit, offset))
    with db() as connection:
        rows = connection.execute(query, args).fetchall()
    return [
        {
            "id": row[0],
            "scanId": row[1],
            "scanner": row[2],
            "ruleId": row[3],
            "title": row[4],
            "severity": row[5],
            "location": row[6],
            "reviewState": row[7],
            "assignee": row[8],
            "evidence": row[9],
        }
        for row in rows
    ]


def project_insights(project: str, credential: str | None) -> dict[str, Any]:
    """Return finding metrics and source-risk summaries for a project."""

    membership(project, credential)
    with db() as connection:
        counts = connection.execute(
            "select count(*),count(*) filter(where review_state='NEEDS_REVIEW'),"
            "count(*) filter(where upper(severity) in ('CRITICAL','HIGH','ERROR')),"
            "avg(extract(epoch from (resolved_at-created_at))/3600) "
            "filter(where resolved_at is not null) from findings where project_id=%s",
            (project,),
        ).fetchone()
        reopened = connection.execute(
            "select count(*) from finding_events where project_id=%s "
            "and previous_state='ACCEPTED' and new_state='NEEDS_REVIEW'",
            (project,),
        ).fetchone()[0]
        recurring = connection.execute(
            "select rule_id,title,count(distinct scan_id) runs from findings "
            "where project_id=%s group by rule_id,title having count(distinct scan_id)>1 "
            "order by runs desc limit 10",
            (project,),
        ).fetchall()
        source_risk = connection.execute(
            "select coalesce(r.name,s.target),count(f.id),"
            "count(f.id) filter(where upper(f.severity) in ('CRITICAL','HIGH','ERROR')) "
            "from scan_requests s left join repositories r on r.id::text=s.target "
            "left join findings f on f.scan_id=s.id where s.project_id=%s "
            "group by coalesce(r.name,s.target) order by 3 desc,2 desc limit 20",
            (project,),
        ).fetchall()
        priority_findings = connection.execute(
            "select f.id,f.scan_id,s.target_type,f.scanner,f.rule_id,f.title,f.severity,"
            "f.location,f.review_state,f.assignee "
            "from findings f join scan_requests s on s.id=f.scan_id "
            "where f.project_id=%s "
            "order by case upper(f.severity) "
            "when 'CRITICAL' then 0 when 'HIGH' then 1 when 'ERROR' then 1 "
            "when 'MEDIUM' then 2 when 'WARNING' then 2 when 'LOW' then 3 "
            "when 'INFO' then 4 when 'INFORMATIONAL' then 4 else 5 end, "
            "case f.review_state when 'NEEDS_REVIEW' then 0 when 'TO_FIX' then 1 "
            "when 'ACCEPTED' then 2 else 3 end, f.created_at desc, f.id "
            "limit 4",
            (project,),
        ).fetchall()
    return {
        "total": counts[0],
        "needsReview": counts[1],
        "highPriority": counts[2],
        "meanTimeToRemediateHours": round(float(counts[3]), 1) if counts[3] is not None else None,
        "reopened": reopened,
        "recurring": [
            {"ruleId": row[0], "title": row[1], "scanCount": row[2]}
            for row in recurring
        ],
        "sourceRisk": [
            {"source": row[0], "findings": row[1], "highPriority": row[2]}
            for row in source_risk
        ],
        "priorityFindings": [
            {
                "id": row[0],
                "scanId": row[1],
                "targetType": row[2],
                "scanner": row[3],
                "ruleId": row[4],
                "title": row[5],
                "severity": row[6],
                "location": row[7],
                "reviewState": row[8],
                "assignee": row[9],
            }
            for row in priority_findings
        ],
    }


def governance(project: str, credential: str | None) -> dict[str, Any]:
    """Return project governance lineage, AI inventory, and audit records."""

    membership(project, credential)
    details = get_ai_provider_details(project)
    with db() as connection:
        counts = connection.execute(
            "select (select count(*) from repositories where project_id=%s),"
            "(select count(*) from scan_profiles where project_id=%s),"
            "(select count(*) from scan_requests where project_id=%s),"
            "(select count(*) from findings where project_id=%s),"
            "(select count(*) from ai_analyses where project_id=%s)",
            (project, project, project, project, project),
        ).fetchone()
        audits = connection.execute(
            "select a.id,a.action,a.resource_type,a.resource_id,a.metadata,a.created_at,u.email "
            "from audit_logs a left join users u on u.id=a.actor_id where a.project_id=%s "
            "order by a.created_at desc limit 100",
            (project,),
        ).fetchall()
    return {
        "aiInventory": details,
        "lineage": {
            "repositories": counts[0],
            "scanConfigurations": counts[1],
            "scans": counts[2],
            "findings": counts[3],
            "analyses": counts[4],
        },
        "guardrails": get_ai_guardrails(project),
        "auditLogs": [
            {
                "id": row[0],
                "action": row[1],
                "resourceType": row[2],
                "resourceId": row[3],
                "metadata": row[4],
                "createdAt": row[5],
                "actor": row[6],
            }
            for row in audits
        ],
    }


def update_finding(
    project: str,
    finding: str,
    payload: FindingUpdateIn,
    credential: str | None,
) -> dict[str, Any]:
    """Apply a finding review or assignee transition and audit it."""

    user, _ = membership(project, credential, write=True)
    if payload.review_state is None and payload.assignee is None:
        raise HTTPException(400, "provide a review state or assignee")
    assignee = payload.assignee.strip().lower() if payload.assignee else None
    with db() as connection:
        previous = connection.execute(
            "select review_state from findings where id=%s and project_id=%s",
            (finding, project),
        ).fetchone()
        if assignee and not connection.execute(
            "select 1 from project_members m join users u on u.id=m.user_id "
            "where m.project_id=%s and lower(u.email)=%s",
            (project, assignee),
        ).fetchone():
            raise HTTPException(400, "assignee must be a current project member")
        row = connection.execute(
            "update findings set review_state=coalesce(%s,review_state),"
            "assignee=case when %s::text is null then assignee else %s end,"
            "updated_at=now(),resolved_at=case when %s in ('ACCEPTED') "
            "then coalesce(resolved_at,now()) when %s='NEEDS_REVIEW' then null "
            "else resolved_at end where id=%s and project_id=%s "
            "returning id,review_state,assignee",
            (
                payload.review_state,
                payload.assignee,
                assignee,
                payload.review_state,
                payload.review_state,
                finding,
                project,
            ),
        ).fetchone()
        if not row:
            raise HTTPException(404, "finding not found")
        if payload.review_state and previous and previous[0] != payload.review_state:
            connection.execute(
                "insert into finding_events(project_id,finding_id,actor_id,previous_state,new_state) "
                "values(%s,%s,%s,%s,%s)",
                (project, finding, user[0], previous[0], payload.review_state),
            )
    audit(
        project,
        user,
        "FINDING_UPDATED",
        "finding",
        finding,
        {"reviewState": payload.review_state, "assignee": assignee},
    )
    return {"id": row[0], "reviewState": row[1], "assignee": row[2]}


def add_comment(
    project: str,
    finding: str,
    payload: CommentIn,
    credential: str | None,
) -> dict[str, uuid.UUID]:
    """Add a project-member comment to an existing finding."""

    user, _ = membership(project, credential, write=True)
    with db() as connection:
        exists = connection.execute(
            "select 1 from findings where id=%s and project_id=%s",
            (finding, project),
        ).fetchone()
        if not exists:
            raise HTTPException(404, "finding not found")
        comment_id = uuid.uuid4()
        connection.execute(
            "insert into comments(id,finding_id,author_id,body) values(%s,%s,%s,%s)",
            (comment_id, finding, user[0], payload.body),
        )
    return {"id": comment_id}
