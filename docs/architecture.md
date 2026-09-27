# Architecture decision record

## ADR-001: service boundaries

The target architecture uses browser-facing Platform, Scan Orchestrator, Findings, AI Assistant, AI Tools, Notifications, Telegram Adapter, and scanner workers. Each process is independently named and containerized. PostgreSQL remains the durable system of record; Redis is disposable; RabbitMQ carries work and domain events; MinIO stores evidence.

The baseline reuses one API implementation image for seven named processes. This proves deployment separation but **does not yet provide true ownership separation**: the APIs currently share one schema and most endpoints remain in Platform. It is an explicit gap, not a completed microservice claim. The intended database ownership is:

| Owner | Durable records |
|---|---|
| Platform | users, identities, sessions, projects, members, invitations, repositories, DAST authorization, audit |
| Orchestrator | scanner registry/version, requests/jobs/artifacts, outbox, deduplication |
| Findings | findings/occurrences, current pointers, comments/events, import receipts, outbox |
| AI | conversations/messages, analyses, tool invocations, usage |
| Notifications | preferences, notifications, delivery attempts |
| Telegram | links/challenges, update inbox/outbox |

Workers accept a versioned job and return a versioned result. Core dispatch should select a registered endpoint by scanner ID rather than branch on scanner type. Workers cannot register themselves and accept no command or image from users.

```plantuml
@startuml
actor User
User --> Web
Web --> Platform
Platform --> Orchestrator
Orchestrator --> RabbitMQ
RabbitMQ --> SemgrepWorker
RabbitMQ --> ZapWorker
SemgrepWorker --> MinIO
ZapWorker --> MinIO
Orchestrator --> Findings
Web --> AI
AI --> AITools
AITools --> Findings
Notifications --> Telegram
Telegram --> AI
database PostgreSQL
Platform --> PostgreSQL
Orchestrator --> PostgreSQL
Findings --> PostgreSQL
AI --> PostgreSQL
@enduml
```

## ADR-002: AI runtime

Python/FastAPI is selected for the AI boundary because provider SDK and validation support is broad. A deterministic demo provider supports offline development and is always labelled. A live adapter is not yet implemented. Retrieved evidence is untrusted data, bounded, redacted, and restricted to read-only allowlisted tools.

## ADR-003: deployment

A single cost-conscious DigitalOcean Droplet is the initial capstone topology. It is less operationally expensive than Kubernetes and retains service/container boundaries, but is not highly available. Hosted untrusted scanning needs separate execution nodes, private networks, and stronger isolation before public multi-tenancy.

