```plantuml


@startuml SecureHub_Logical_Architecture

title SecureHub — Logical Architecture

top to bottom direction

skinparam shadowing false
skinparam componentStyle rectangle
skinparam nodesep 35
skinparam ranksep 40
skinparam linetype ortho

skinparam rectangleBackgroundColor #f8f9fa
skinparam componentBackgroundColor #e8f4fd
skinparam databaseBackgroundColor #fff3e0
skinparam cloudBackgroundColor #f8f9fa

actor "User" as user

' ==========================================================
' PUBLIC EDGE — PRESENTATION AND API BOUNDARY
' ==========================================================

rectangle "Public Edge\n<<subsystem>>" as edge {

    component "React SPA" as spa

    component "Platform API Edge\n<<subsystem>>\nSession | Domain Routing" as gateway
}

' ==========================================================
' TRUSTED CONTROL PLANE — APPLICATION LOGIC
' ==========================================================

rectangle "Trusted Control Plane\n<<subsystem>>" as trusted {

    component "Identity / RBAC\n<<control>>" as identity

    component "Scan API\n<<control>>\nCreate | Cancel | Status" as scan

    component "Recovery Role\n<<control>>\nLease Expiry | Retry Scheduling" as recovery

    component "Findings API\n<<subsystem>>" as findings_api

    component "Findings Consumer\n<<control>>\nIdempotent Ingest" as findings_consumer

    component "Scan Event Consumer\n<<control>>\nFinalize Scan | AI Follow-up" as scan_events

    component "AI Analysis Service\n<<control>>" as ai

    component "Notifications\n<<control>>" as notifications

    package "Domain Entities" as domain {

        entity "Scan Request\n<<entity>>" as scan_request

        entity "Scan Job\n<<entity>>" as scan_job

        entity "Scan Attempt\n<<entity>>" as scan_attempt

        entity "Scan Attempt Result\n<<entity>>" as scan_result

        entity "Finding\n<<entity>>" as finding

        entity "Inbox / Outbox Message\n<<entity>>" as messages
    }

    database "Shared PostgreSQL\n<<infrastructure>>\nscan_requests | scan_jobs | scan_attempts\nscan_attempt_results | inbox/outbox | findings" as db
}

' ==========================================================
' MESSAGING — ASYNCHRONOUS COMMUNICATION BOUNDARY
' ==========================================================

rectangle "Messaging\n<<subsystem>>" as messaging {

    component "Transactional Outbox Relay\n<<infrastructure>>\nPublisher Confirms" as relay

    queue "RabbitMQ Durable Queues\n<<infrastructure>>\nSAST | DAST | Findings Events | DLQs" as rabbit
}

' ==========================================================
' RESTRICTED EXECUTION — SECURITY BOUNDARY
' ==========================================================

rectangle "Restricted Execution Zone\n<<subsystem>>" as execution {

    component "SAST Workers × N\n<<control>>\nSemgrep | Prefetch 1" as sast

    component "DAST Workers × N\n<<control>>\nOWASP ZAP | Prefetch 1" as dast
}

' ==========================================================
' EXTERNAL SYSTEMS
' ==========================================================

cloud "Approved GitHub Repositories\n<<boundary>>" as git

cloud "Authorized HTTPS Targets\n<<boundary>>" as targets

cloud "LLM Provider\n<<boundary>>" as llm

' ==========================================================
' USER INTERACTION
' ==========================================================

user --> spa
spa --> gateway

gateway --> identity
gateway --> scan
gateway --> findings_api

' ==========================================================
' DOMAIN OPERATIONS AND PERSISTENCE
' ==========================================================

scan --> db : Transactional request/job/outbox

recovery --> db : Expire leases / schedule retries

findings_api --> db : Query findings

findings_consumer --> db : Validate result / write findings

scan_events --> db : Finalize after ingestion

notifications --> db : Read notification events

db ..> relay : Committed outbox rows

' ==========================================================
' ASYNCHRONOUS MESSAGING
' ==========================================================

relay --> rabbit : Persistent publish + confirm

rabbit --> sast : SAST work
rabbit --> dast : DAST work
rabbit --> findings_consumer : FindingsIngestRequested
rabbit --> scan_events : FindingsIngested

' ==========================================================
' SCAN EXECUTION
' ==========================================================

sast --> scan : Internal claim / heartbeat / result
dast --> scan : Internal claim / heartbeat / result

scan --> db : Verify fence/lease\nSave raw + normalized JSONB

' ==========================================================
' AI ANALYSIS
' ==========================================================

scan_events --> ai : Optional AI follow-up
ai --> llm : HTTPS API

' ==========================================================
' EXTERNAL SCAN TARGETS
' ==========================================================

sast --> git : Read-only clone\nApproved source
dast --> targets : Allow-listed targets only

' ==========================================================
' DOMAIN ENTITY PERSISTENCE
' ==========================================================

domain ..> db : Persisted domain state

@enduml


```
