# SecureHub — Domain-Driven Design Diagrams

## 1. Context Map

```plantuml
@startuml SecureHub_Context_Map
 
title SecureHub — Bounded Context Map\nDomain view derived from the logical architecture (no deployment concerns)
 
skinparam shadowing false
skinparam componentStyle rectangle
skinparam nodesep 60
skinparam ranksep 80
skinparam rectangleBorderColor #555555
skinparam componentBorderColor #555555
skinparam noteBackgroundColor #fffde7
 
' Notation: arrows between contexts point UPSTREAM (U) -> DOWNSTREAM (D).
' Arrows to external systems point from the context to the system it depends on.
' OHS = Open Host Service | PL = Published Language | CF = Conformist | ACL = Anticorruption Layer
 
rectangle "Identity & Access\n<<Bounded Context>> <<Supporting>>\nLogical: Identity / RBAC" as idc {
    component "User\nSession\nProject (authorization scope)\nProjectMember / Role" as id_core
}
 
rectangle "Scan Orchestration\n<<Bounded Context>> <<Core>>\nLogical: Scan API | Recovery Role | Scan Event Consumer" as scc {
    component "ScanRequest (aggregate root)\nScanJob | ScanAttempt\nScanAttemptResult" as sc_core
}
 
rectangle "Scanner Execution\n<<Bounded Context>> <<Supporting>>\nLogical: SAST / DAST Workers\n(no persistent aggregates, no database)" as exc {
    component "Scan run (transient)\nSemgrep adapter | OWASP ZAP adapter\nNormalization ACL (raw report → normalized result v1)" as ex_core
}
 
rectangle "Findings\n<<Bounded Context>> <<Core>>\nLogical: Findings API + Consumer" as fnc {
    component "Finding (aggregate root)\nFindingsIngest (service)" as fn_core
}
 
rectangle "AI Analysis\n<<Bounded Context>> <<Supporting>>\nLogical: AI Analysis Service" as aic {
    component "AiAnalysis" as ai_core
}
 
rectangle "Notifications\n<<Bounded Context>> <<Generic>>\nLogical: Notifications" as ntc {
    component "Notification" as nt_core
}
 
cloud "GitHub\n(approved repositories)\n<<External>>" as git_ext
cloud "Authorized HTTPS Targets\n<<External>>" as target_ext
cloud "LLM Provider\n<<External>>" as llm_ext
 
' ---- Identity & Access: upstream of every context that authorizes actors ----
idc --> scc : [U] OHS + PL → [D] CF\nActor / project role decisions
idc --> fnc : [U] OHS + PL → [D] CF\nActor / project role decisions
idc --> aic : [U] OHS + PL → [D] CF\nActor / project role decisions
idc --> ntc : [U] OHS + PL → [D] CF\nActor / project role decisions
 
' ---- Scan Orchestration <-> Scanner Execution ----
scc --> exc : [U] OHS + PL → [D] CF\nScanner job protocol:\nScannerJobRequested (async)\nclaim | heartbeat | result (internal API)
 
' ---- Scan Orchestration <-> Findings: event choreography ----
scc <--> fnc : Partnership (PL)\nFindingsIngestRequested →\n← FindingsIngested
 
' ---- Findings feeds AI; AI serves Scan Orchestration ----
fnc --> aic : [U] OHS → [D] CF\nFinding read model for analysis
aic --> scc : [U] Supplier → [D] Customer\nAI follow-up request\n(after FindingsIngested)
 
' ---- Notifications serves Scan Orchestration ----
ntc --> scc : [U] Supplier → [D] Customer\nRecord notification\n(scan finalized / failed / retried)
 
' ---- External systems ----
exc --> git_ext : CF\nread-only clone
exc --> target_ext : CF\nHTTPS scan (customer-owned)
aic --> llm_ext : ACL\nprovider-agnostic client
 
note bottom of scc
    Core domain. Aggregate root ScanRequest owns ScanJob, ScanAttempt
    and ScanAttemptResult. Enforces fencing tokens, lease expiry,
    attempt limits and the scan state machine. Validates the normalized
    result submitted by Scanner Execution, whose adapters host the ACL
    that normalizes raw scanner reports.
end note
 
note bottom of fnc
    Findings reads the ACCEPTED normalized result of Scan Orchestration
    (shared PostgreSQL schema, "Published Language": normalized result v1).
    Deduplication: SHA-256 fingerprint of {scanner, ruleId, location, title}.
    Idempotency: inbox marker.
end note
 
note bottom of ntc
    Integration is an in-process module call on the shared schema;
    Scan Orchestration must not write notification tables directly.
end note
 
note as N1
    Contexts are not messaging infrastructure. RabbitMQ and the
    transactional outbox/inbox are transport and reliability mechanisms
    for the Published Language; they are not bounded contexts.
end note
 
@enduml
```

---

## 2. Bounded Context Detail — Scan Orchestration (core domain)

```plantuml
@startuml SecureHub_Scan_Aggregate

title Scan Orchestration — Aggregate, Services and Domain Events

skinparam shadowing false
skinparam classBackgroundColor #f0f8ff
skinparam classBorderColor #336699
skinparam noteBackgroundColor #fffde7
skinparam noteBorderColor #f0a500
skinparam packageBackgroundColor #f8f9fa
skinparam nodesep 40
skinparam ranksep 50

package "Scan Orchestration Context" {

    class "ScanRequest\n<<Aggregate Root>>" as ScanRequest {
        + id : UUID
        + project_id : UUID  <<reference by identity: Identity & Access>>
        + target_type : SAST | DAST
        + target : string
        + status : ScanStatus
        + idempotency_key : string?
        + correlation_id : UUID
        + created_at : timestamp
        + started_at : timestamp?
        + completed_at : timestamp?
        + failure_reason : string?
        --
        + enqueue() : ScannerJobRequested
        + requestCancel() : status → CANCELLATION_REQUESTED
        + finalize(outcome) : status → SUCCEEDED | INCOMPLETE | FAILED | CANCELLED
    }

    class "ScanJob\n<<Entity>>" as ScanJob {
        + id : UUID
        + job_type : SAST | DAST
        + state : ScanStatus
        + attempt_count : int
        + max_attempts : int (3)
        + current_attempt_id : UUID?
        + fencing_counter : int
        + next_attempt_at : timestamp?
        + hard_deadline_at : timestamp?
        + cancel_requested_at : timestamp?
        --
        + claim(worker_id) : ScanAttempt
        + scheduleRetry(delay) : state → RETRY_WAIT
        + expire() : attempt → TIMED_OUT, then RETRY_WAIT | FAILED | CANCELLED
    }

    class "ScanAttempt\n<<Entity>>" as ScanAttempt {
        + id : UUID
        + attempt_number : int
        + worker_id : string
        + fencing_token : int
        + state : RUNNING | SUCCEEDED | INCOMPLETE | FAILED | TIMED_OUT | CANCELLED
        + lease_expires_at : timestamp
        + started_at : timestamp
        + last_heartbeat_at : timestamp
        + finished_at : timestamp?
        + failure_code : string?
        --
        + renewLease() : lease_expires_at extended
        + cancel() : state → CANCELLED
        + acceptResult(report, fencing_token) : ScanAttemptResult
    }

    class "ScanAttemptResult\n<<Entity (identity shared with ScanAttempt)>>" as ScanAttemptResult {
        + attempt_id : UUID
        + outcome : SUCCEEDED | INCOMPLETE | FAILED | CANCELLED
        + acceptance_status : ACCEPTED | CANCELLED_NON_AUTHORITATIVE | LATE_SUPERSEDED
        + raw_report_json : JSONB (never exposed by a public API)
        + normalized_result_json : JSONB
        + sha256 : string
        + size_bytes : int
        + failure_code : string?
    }

    enum "ScanStatus\n<<Value Object>>" as ScanStatus {
        QUEUED
        RUNNING
        PROCESSING_RESULTS
        RETRY_WAIT
        CANCELLATION_REQUESTED
        SUCCEEDED
        INCOMPLETE
        FAILED
        CANCELLED
    }

    class "ScanApi\n<<Application Service>>\nLogical: Scan API" as ScanApi {
        + createScan(project, target, idempotency_key)
        + cancelScan(scan_id)
        + claim(job_id, worker_id)
        + heartbeat(attempt_id, fencing_token)
        + submitResult(attempt_id, fencing_token, raw_report)
    }

    class "LeaseRecoveryService\n<<Domain Service>>\nLogical: Recovery Role" as Recovery {
        + expireLeases(now)
        + scheduleRetries()
        + redriveFindingsEvents()
    }

    class "ScanEventHandler\n<<Application Service>>\nLogical: Scan Event Consumer" as ScanEvents {
        + on(FindingsIngested)
        --
        finalize scan | request AI follow-up | record notification
    }

    ScanRequest "1" *-- "1" ScanJob : owns
    ScanJob "1" *-- "0..*" ScanAttempt : attempts
    ScanAttempt "1" *-- "0..1" ScanAttemptResult : result
    ScanRequest ..> ScanStatus : status (projection of job state)
    ScanJob ..> ScanStatus : state
    ScanApi ..> ScanRequest : creates / cancels
    ScanApi ..> ScanAttempt : claim / heartbeat / result
    Recovery ..> ScanJob : expire / retry
    ScanEvents ..> ScanRequest : finalize
}

package "Reliable Messaging (persistence pattern, not domain model)" {
    class "OutboxEvent\n<<Infrastructure>>" as OutboxEvent {
        + id : UUID
        + aggregate_type : string
        + aggregate_id : UUID
        + event_type : string
        + event_version : int
        + exchange_name : string
        + routing_key : string
        + payload : JSONB
        + status : PENDING | PUBLISHED
        + deduplication_key : string (unique)
        + trace_headers : JSONB
        + available_at : timestamp
        + published_at : timestamp?
        + publish_attempts : int
        + last_error : string?
        + created_at : timestamp
    }

    class "InboxEvent\n<<Infrastructure>>" as InboxEvent {
        + event_id : UUID
        + consumer_name : string
        + payload_sha256 : string
        + processed_at : timestamp
        --
        unique(event_id, consumer_name)
    }
}

package "Domain Events (Published Language)" {
    class "ScannerJobRequested\n<<Domain Event>>" as EvtJobRequested {
        eventId : UUID
        eventType = "ScannerJobRequested"
        eventVersion = 1
        occurredAt : ISO-8601
        jobId : UUID
        scanId : UUID
        scanType : SAST | DAST
        correlationId : UUID
    }

    class "FindingsIngestRequested\n<<Domain Event>>" as EvtIngestReq {
        eventId : UUID
        eventType = "FindingsIngestRequested"
        eventVersion = 1
        occurredAt : ISO-8601
        projectId : UUID
        scanId : UUID
        jobId : UUID
        attemptId : UUID
        outcome : SUCCEEDED | INCOMPLETE
    }

    class "FindingsIngested\n<<Domain Event>>\nemitted by Findings context" as EvtIngested {
        eventId : UUID
        eventType = "FindingsIngested"
        eventVersion = 1
        occurredAt : ISO-8601
        projectId : UUID
        scanId : UUID
        attemptId : UUID
        outcome : SUCCEEDED | INCOMPLETE
        findingCount : int
    }
}

ScanJob ..> EvtJobRequested : «emits» on enqueue / retry
ScanAttemptResult ..> EvtIngestReq : «emits» when ACCEPTED
ScanEvents ..> EvtIngested : «consumes»
EvtJobRequested ..> OutboxEvent : persisted in same transaction
EvtIngestReq ..> OutboxEvent : persisted in same transaction
ScanEvents ..> InboxEvent : idempotency guard

note top of ScanRequest
    Lifecycle:
    QUEUED → RUNNING → PROCESSING_RESULTS
    RUNNING → RETRY_WAIT → QUEUED
    CANCELLATION_REQUESTED → CANCELLED
    terminal: SUCCEEDED | INCOMPLETE | FAILED | CANCELLED
    Each attempt has its own lease and fencing token;
    only the current, unexpired attempt can be accepted.
    Cancellation does not interrupt PROCESSING_RESULTS: a result has
    already been accepted and findings finalization is in progress.
end note

note bottom of ScanAttemptResult
    acceptance_status decides authority:
    ACCEPTED — current attempt, valid fence, scan not cancelled
    CANCELLED_NON_AUTHORITATIVE — current attempt, scan cancelled
    LATE_SUPERSEDED — stale fencing token or expired lease
    Only ACCEPTED results move the scan to PROCESSING_RESULTS.
end note

note right of OutboxEvent
    The deduplication_key prevents duplicate dispatch. The relay polls
    PENDING rows and publishes with publisher confirms; delivery is
    at-least-once. Recovery redrives stale PUBLISHED Findings events
    that have no inbox marker.
end note

@enduml
```

---

## 3. Bounded Context Detail — Findings (core domain)

```plantuml
@startuml SecureHub_Findings_Aggregate

title Findings — Aggregate, Service and Domain Events

skinparam shadowing false
skinparam classBackgroundColor #f0fff0
skinparam classBorderColor #336633
skinparam noteBackgroundColor #fffde7
skinparam nodesep 40
skinparam ranksep 50

package "Findings Context" {

    class "Finding\n<<Aggregate Root>>" as Finding {
        + id : UUID
        + project_id : UUID  <<reference by identity>>
        + scan_id : UUID  <<reference by identity>>
        + attempt_id : UUID  <<reference by identity>>
        + scanner : string
        + rule_id : string
        + title : string
        + severity : INFO | LOW | MEDIUM | HIGH | CRITICAL | WARNING | ERROR
        + location : string?
        + evidence : JSONB
        + review_state : string
        + assignee : string?
        + resolved_at : timestamp?
        + fingerprint : string
        + created_at : timestamp
        + updated_at : timestamp
        --
        fingerprint = SHA-256({scanner, ruleId, location, title})
        unique(project_id, scan_id, fingerprint)
    }

    class "FindingsIngest\n<<Application Service>>\nLogical: Findings Consumer" as FindingsIngest {
        + process(FindingsIngestRequested)
        --
        One DB transaction, then AMQP ack:
        1. insert inbox marker (idempotency guard)
        2. read ACCEPTED normalized result
        3. insert Finding rows (on conflict do nothing)
        4. insert FindingsIngested outbox row
    }

    class "FindingsQuery\n<<Application Service>>\nLogical: Findings API" as FindingsQuery {
        + list(project, scan, filters)
        + get(finding_id)
        --
        requires Identity & Access role decision
    }
}

package "Reliable Messaging (persistence pattern)" {
    class "InboxEvent\n<<Infrastructure>>" as FInboxEvent {
        + event_id : UUID
        + consumer_name = "findings-ingest-v1"
        + payload_sha256 : string
    }

    class "OutboxEvent\n<<Infrastructure>>" as FOutboxEvent {
        + event_type = "FindingsIngested"
        + routing_key = "events.findings-ingested.v1"
        + deduplication_key = "findings-ingested:{attempt_id}"
        + payload : FindingsIngested JSON
    }
}

package "Domain Events (Published Language)" {
    class "FindingsIngestRequested\n<<Domain Event>>\nemitted by Scan Orchestration" as EvtReq
    class "FindingsIngested\n<<Domain Event>>" as EvtDone {
        findingCount : int
    }
}

FindingsIngest ..> Finding : creates
FindingsQuery ..> Finding : reads
FindingsIngest ..> FInboxEvent : checks / inserts
FindingsIngest ..> FOutboxEvent : writes
FindingsIngest ..> EvtReq : «consumes»
FindingsIngest ..> EvtDone : «emits»

note bottom of Finding
    Up to 10,000 findings per scan ingest.
    The fingerprint-based unique constraint makes the insert idempotent,
    so at-least-once delivery cannot create duplicate rows.
end note

@enduml
```