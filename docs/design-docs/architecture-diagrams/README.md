# SecureHub architecture

This directory is the entrypoint to SecureHub's architecture documentation. The primary view is [05-logical-architecture.md](05-logical-architecture.md), a PlantUML component diagram describing the system's logical architecture and trust boundaries; it replaces the earlier per-topology Mermaid diagrams, `docs/architecture.md`, and `docs/acceptance.md`. Supporting sequence diagrams and specifications expand on the runtime flows that view hints at.

## What's in this package

| Document | Type | What it covers |
| --- | --- | --- |
| [05-logical-architecture.md](05-logical-architecture.md) | Logical architecture | Current scanner design, trust boundaries, shared transitional PostgreSQL schema, RabbitMQ queues, and the separately scalable worker and recovery roles. |
| [06-scan-creation.md](06-scan-creation.md) | Sequence diagram | Scan creation and transactional outbox, worker claim, report persistence, Findings ingestion, and final scan status. |
| [07-worker-claim.md](07-worker-claim.md) | Sequence diagram | Lease expiry recovery: RabbitMQ redelivery, DB-authoritative claim checks, recovery scheduling, a new fenced attempt, and stale result handling. |
| [08-entity-relationship-diagram.md](08-entity-relationship-diagram.md) | ER diagram | Current scanner tables from migration `018`: requests, jobs, attempts, DB-only raw JSON result evidence, outbox/inbox, and finding lineage. |
| [12-digitalocean-doks-preprod.md](12-digitalocean-doks-preprod.md) | Deployment architecture | Preprod on DigitalOcean Kubernetes: one workload per process, scanner scale-to-zero, monthly cost, data retention, CI-to-CD flow, and access scopes. |
| [../scanner-orchestration.md](../scanner-orchestration.md) | Implementation reference | Table responsibilities, state meanings, event flow, retry/recovery behavior, raw-report storage, and local migration workflow. Migrated to `openspec/specs/scanner-orchestration/spec.md`. |
| [../api-specification.md](../api-specification.md) | Specification | Resource-oriented REST contract: endpoint catalog and minimum roles, gateway authentication with per-service authorization, idempotency keys, and rate-limit behavior. Migrated to `openspec/specs/api/spec.md`. |
| [../observability.md](../observability.md) | Specification | Structured logging, distributed tracing with end-to-end correlation IDs, and metrics for answering "what happened to this scan?". Migrated to `openspec/specs/observability/spec.md`. |
| [architecture-gap-work-items.md](architecture-gap-work-items.md) | Gap analysis | Ordered work items mapping each target-architecture capability above to the current (transitional) code, with file/symbol/migration evidence. Migrated to `openspec/changes/architecture-gap-work-items/`. |

## Scope of the logical diagram

The diagram is a **logical decomposition**, not a deployment manifest. It groups the system into four boundaries plus external systems:

- **Public Edge** — the React SPA, Caddy TLS termination, and Nginx `/api` proxy. The platform API performs session resolution and domain authorization; the browser cannot reach domain modules directly.
- **Trusted Control Plane** — Identity, Scan, Findings, Notification, and AI services. The current implementation uses one shared PostgreSQL cluster/schema as a transitional boundary. Scan state, attempts, raw reports, and event processing are durable there.
- **Messaging** — the transactional outbox relay, RabbitMQ job/event queues and dead-letter queues. RabbitMQ transports work; PostgreSQL remains the source of truth.
- **Restricted Execution Zone** — horizontally scalable SAST (Semgrep) and DAST (OWASP ZAP) workers on a separate network. Workers use queue-only RabbitMQ users and per-attempt API credentials, have no database credentials or direct internet route, and reach GitHub or one authorized DAST origin through a destination-aware egress proxy. Kubernetes applies CPU, memory, temporary-storage and wall-clock bounds.
- **External systems** — Git providers, authorized DAST targets, Telegram, and the LLM provider.
- **Observability** — metrics, centralized logs, and distributed tracing.

Annotations describe the implemented scan lifecycle (`QUEUED`, `RUNNING`, `RETRY_WAIT`, `PROCESSING_RESULTS`, then a terminal state), attempt-level lease and fencing state, recovery by a separate Recovery role, and at-least-once delivery with idempotent consumers. PostgreSQL is the state source; RabbitMQ only carries work and events. Raw reports are stored in PostgreSQL `jsonb`; MinIO/S3 is deferred.

For current implementation status, review the root [`README.md`](../../README.md). The API boundaries in the logical diagrams are domain modules composed in one platform API process; queue consumers, recovery, and scanner workers remain separate processes. For directory layout, deployability, and ownership rules, see [`docs/repository-structure.md`](../repository-structure.md).

## Rendering

The `05`–`07` and `12` diagrams are authored in PlantUML; `08-entity-relationship-diagram.md` is a Mermaid `erDiagram`. View the PlantUML diagrams inline on GitHub with a browser plugin, or render them from the command line. GitHub renders the Mermaid ER diagram natively, so no plugin is needed for it.

### In the browser (GitHub)

GitHub does not render PlantUML natively. Install a PlantUML browser plugin from [here](https://github.com/plantuml/plantuml-for-github) so these diagrams render in place when you browse the files on github.com.
