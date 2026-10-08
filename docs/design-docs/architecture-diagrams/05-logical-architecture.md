```plantuml
@startuml SecureHub_Compact

title SecureHub Architecture

skinparam shadowing false
skinparam componentStyle rectangle
skinparam nodesep 35
skinparam ranksep 40

actor "User" as user

rectangle "Public Edge" as edge {
    component "React SPA" as spa
    component "API Gateway\nTLS | AuthN | Rate Limit" as gateway
}

rectangle "Trusted Control Plane" as trusted {

    component "Identity / RBAC Service" as identity
    component "Scan Service\nSource of Truth\nState | Lease | Reaper" as scan
    component "Findings Service\nIdempotent Ingest" as findings
    component "Notification Service" as notification
    component "AI Service\nScan / Finding Summary" as ai
    component "Projects Service" as projects

    database "identity_db" as identitydb
    database "scan_db + outbox" as scandb
    database "findings_db" as findingsdb
    database "notification_db" as notificationdb
    database "projects_db" as projectsdb
}

rectangle "Messaging" as messaging {

    component "Outbox Relay" as relay
    queue "RabbitMQ\nJob Queues | DLQ" as rabbit
    component "Domain Events" as events
}

rectangle "Restricted Execution Zone" as execution {

    component "SAST Workers × N\nSemgrep" as sast
    component "DAST Workers × N\nOWASP ZAP" as dast
}

cloud "Git Provider" as git
cloud "Authorized Targets" as targets
cloud "Telegram" as telegram
cloud "LLM" as llm

user --> spa
spa --> gateway

gateway --> identity
gateway --> scan
gateway --> findings
gateway --> ai
gateway --> projects

scandb --> relay
relay --> rabbit
relay --> events
events --> notification

identity --> identitydb
scan --> scandb
findings --> findingsdb
notification --> notificationdb
projects --> projectsdb
ai --> findings

rabbit --> sast
rabbit --> dast

sast --> scan : claim / heartbeat /\ncomplete
dast --> scan : claim / heartbeat /\ncomplete

sast --> findings : results
dast --> findings : results

sast --> git : read-only | pinned commit
dast --> targets : allow-listed only
notification --> telegram
ai --> llm


rectangle "Observability" as observability {
    component "Metrics" as metrics
    component "Centralized Logs" as logs
    component "Distributed Tracing" as tracing
}



note top of scan
    QUEUED → CLAIMED → RUNNING
              ↓
    COMPLETED | FAILED | CANCELLED | TIMED_OUT

    CAS (Compare-and-set) claim + fencing token
    Lease + heartbeat
    Reaper recovers expired jobs
end note

note right of execution
    Potentially compromised workers:

    • No DB credentials
    • Restricted egress
    • Ephemeral workspace
    • Resource / time limits
    • Scoped credentials
    • DAST SSRF / redirect controls
end note

note right of rabbit
    At-least-once delivery
    Idempotent consumers
    Prefetch = 1 initially
end note

@enduml
```