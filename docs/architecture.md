# Architecture decision record

## ADR-001: service boundaries

The current baseline uses a browser-facing API Gateway, seven independently deployed domain API services, and independently containerized scanner workers. PostgreSQL is the durable system of record. Planned Redis, RabbitMQ, and object-storage infrastructure is optional and is not started by default because the application does not yet depend on it.

Each service has its own entry point, Dockerfile, health check, route allowlist, real API Gateway caller, and operational lifecycle. Hardened authentication, validation, database, and provider code remains a shared library. Services currently share a PostgreSQL schema, so storage isolation is incomplete. Intended durable ownership is:

| Owner | Durable records |
|---|---|
| Authentication | users, external identities, credentials, and sessions |
| Projects | projects, members, invitations, repositories, DAST authorization, and global administration |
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
Web --> ApiGateway
ApiGateway --> Authentication
ApiGateway --> Projects
ApiGateway --> Scans
ApiGateway --> Findings
ApiGateway --> AI
ApiGateway --> Notifications
ApiGateway --> Telegram
Scans --> SemgrepWorker
Scans --> ZapWorker
SemgrepWorker --> MinIO
ZapWorker --> MinIO
database PostgreSQL
Authentication --> PostgreSQL
Projects --> PostgreSQL
Scans --> PostgreSQL
Findings --> PostgreSQL
AI --> PostgreSQL
Notifications --> PostgreSQL
Telegram --> PostgreSQL
@enduml
```

## ADR-002: AI runtime

Python/FastAPI is selected for the AI boundary because provider SDK and validation support is broad. A deterministic demo provider supports offline development and is always labelled. A live adapter is not yet implemented. Retrieved evidence is untrusted data, bounded, redacted, and restricted to read-only allowlisted tools.

## ADR-003: deployment

A single cost-conscious DigitalOcean Droplet is the initial capstone topology. It is less operationally expensive than Kubernetes and retains service/container boundaries, but is not highly available. Hosted untrusted scanning needs separate execution nodes, private networks, and stronger isolation before public multi-tenancy.
