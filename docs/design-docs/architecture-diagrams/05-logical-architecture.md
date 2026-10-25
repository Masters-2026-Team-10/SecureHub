```plantuml
@startuml SecureHub_Logical_Architecture

title SecureHub Scanner Architecture

skinparam shadowing false
skinparam componentStyle rectangle
skinparam nodesep 35
skinparam ranksep 40

actor "User" as user

rectangle "Public Edge" as edge {
    component "React SPA" as spa
    component "Platform API Edge\nSession | Domain Routing" as gateway
}

rectangle "Trusted Control Plane" as trusted {
    component "Scan API\nCreate | Cancel | Status" as scan
    component "Recovery Role\nLease Expiry | Retry Scheduling" as recovery
    component "Findings API + Consumer\nIdempotent Ingest" as findings
    component "Scan Event Consumer\nFinalize Scan | AI Follow-up" as scan_events
    component "AI Analysis Service" as ai
    component "Identity / RBAC" as identity
    component "Notifications" as notifications
    database "Shared PostgreSQL\nscan_requests | scan_jobs | scan_attempts\nscan_attempt_results | outbox/inbox | findings" as db
}

rectangle "Messaging" as messaging {
    component "Transactional Outbox Relay\nPublisher Confirms" as relay
    queue "RabbitMQ Durable Queues\nSAST | DAST | Findings Events | DLQs" as rabbit
}

rectangle "Restricted Execution Zone" as execution {
    component "SAST Workers × N\nSemgrep | Prefetch 1" as sast
    component "DAST Workers × N\nOWASP ZAP | Prefetch 1" as dast
}

cloud "Approved GitHub Repositories" as git
cloud "Authorized HTTPS Targets" as targets
cloud "LLM Provider" as llm

user --> spa
spa --> gateway
gateway --> identity
gateway --> scan
gateway --> findings

scan --> db : transactional request/job/outbox
recovery --> db : expire leases and schedule retries
db --> relay : committed outbox rows
relay --> rabbit : persistent publish + confirm
rabbit --> sast : SAST work
rabbit --> dast : DAST work
rabbit --> findings : FindingsIngestRequested
rabbit --> scan_events : FindingsIngested

sast --> scan : internal claim / heartbeat / result
dast --> scan : internal claim / heartbeat / result
scan --> db : verify fence/lease; save raw + normalized JSONB

findings --> db : read accepted result; write findings + outbox
scan_events --> db : finalize after ingestion
scan_events --> ai : optional AI follow-up
ai --> llm
notifications --> db

sast --> git : read-only clone of approved source
dast --> targets : allow-listed targets only

note top of db
    One shared PostgreSQL schema is used today.
    It is the source of truth for scan state,
    attempts, leases, results, and inbox/outbox.
    Raw scanner JSON is stored in raw_report_json (jsonb).
    It is not returned by a public API.
    MinIO/S3 is deferred for team discussion.
end note

note right of scan
    Scan lifecycle:
    QUEUED → RUNNING → PROCESSING_RESULTS
    RUNNING → RETRY_WAIT → QUEUED
    terminal: SUCCEEDED | INCOMPLETE | FAILED | CANCELLED
    cancellation: CANCELLATION_REQUESTED → CANCELLED

    Each attempt has its own lease and fencing token.
    Only the current, unexpired attempt can be accepted.
end note

note right of execution
    Workers have no database credentials.
    They use the internal Scan API and RabbitMQ.
    They run one scan at a time per container,
    in an ephemeral workspace with time limits.
end note

note right of rabbit
    At-least-once delivery; duplicate deliveries are expected.
    RabbitMQ does not own scan state or decide result authority.
    Recovery detects expired DB leases, creates retries,
    and redrives Findings events without inbox markers.
end note

note bottom of trusted
    Authentication, Scan, Findings, AI, and Notification APIs
    are domain modules in one platform API deployment.
    Recovery, relay, and event consumers remain separate processes.
end note

@enduml
```
