```plantuml
@startuml SecureHub_Scan_Lifecycle

title Scan Request, Execution and Result Ingestion

actor User
participant "Platform API Edge" as Gateway
participant "Scan API Module" as Scan
database "Shared PostgreSQL" as DB
participant "Outbox Relay" as Relay
queue "RabbitMQ" as MQ
participant "Scanner Worker" as Worker
participant "Findings Consumer" as Findings
participant "Scan Event Consumer" as Finalizer

== Create scan ==

User -> Gateway : POST /projects/{project}/scans
Gateway -> Scan : Authenticated request
Scan -> Scan : Check project membership,
Scan -> Scan : target approval and Idempotency-Key
Scan -> DB : BEGIN
Scan -> DB : INSERT scan_requests (QUEUED)
Scan -> DB : INSERT scan_jobs + target snapshot
Scan -> DB : INSERT ScannerJobRequested outbox event
Scan -> DB : COMMIT
Scan --> Gateway : 202 Accepted + scan/job IDs
Gateway --> User : status = QUEUED

== Publish and claim ==

Relay -> DB : Lock due outbox rows
DB --> Relay : ScannerJobRequested
Relay -> MQ : Publish persistent message
MQ --> Relay : Publisher confirm
Relay -> DB : Mark outbox row PUBLISHED
MQ -> Worker : Deliver job (manual acknowledgement)
Worker -> Scan : Claim job + worker ID + scanner type
Scan -> DB : Lock job and request rows
Scan -> DB : INSERT scan_attempts; increment fence;
Scan -> DB : set RUNNING + lease deadline
Scan --> Worker : attempt ID + fencing token + snapshot

== Heartbeat and run ==

loop While scanner runs
    Worker -> Scan : Heartbeat(attempt ID, fencing token)
    Scan -> DB : Verify current attempt; extend lease
    Scan --> Worker : Lease active / cancellation requested
end

== Persist scanner output ==

Worker -> Scan : Submit outcome + raw report + normalized findings
Scan -> DB : Verify current fencing token and unexpired lease
Scan -> DB : INSERT raw_report_json (jsonb), normalized JSON,
Scan -> DB : digest, byte size and acceptance status
Scan -> DB : Set PROCESSING_RESULTS; insert FindingsIngestRequested outbox
Scan --> Worker : Result persisted
Worker -> MQ : ACK delivery

== Ingest findings ==

Relay -> DB : Read FindingsIngestRequested
Relay -> MQ : Publish event + publisher confirm
MQ -> Findings : Deliver event
Findings -> DB : Validate attempt/result; insert inbox marker
Findings -> DB : Read normalized JSON by attempt ID
Findings -> DB : Insert findings idempotently + FindingsIngested outbox
Findings --> MQ : ACK after DB commit

Relay -> DB : Read FindingsIngested
Relay -> MQ : Publish event + publisher confirm
MQ -> Finalizer : Deliver event
Finalizer -> DB : Validate accepted attempt and project
Finalizer -> DB : Mark scan/job SUCCEEDED or INCOMPLETE
Finalizer -> DB : Insert completion notification
Finalizer --> MQ : ACK after DB commit

note over DB
Raw report JSON stays in PostgreSQL for now.
It is evidence stored per attempt, and public APIs expose
only attempt metadata, digest, and byte size.
MinIO/S3 is deferred pending team discussion.
end note

@enduml
```
