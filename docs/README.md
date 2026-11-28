# SecureHub architecture

This directory is the entrypoint to SecureHub's architecture documentation. The primary view is [05-logical-architecture.md](05-logical-architecture.md), a PlantUML component diagram describing the system's logical architecture and trust boundaries; it replaces the earlier per-topology Mermaid diagrams, `docs/architecture.md`, and `docs/acceptance.md`. Supporting sequence diagrams and specifications expand on the runtime flows that view hints at.

## What's in this package

| Document | Type | What it covers |
| --- | --- | --- |
| [05-logical-architecture.md](05-logical-architecture.md) | Logical architecture | Logical decomposition and trust boundaries across the edge, control plane, messaging, execution zone, external systems, and observability. |
| [06-scan-creation.md](06-scan-creation.md) | Sequence diagram | Scan creation through the transactional outbox: the atomic `scan`/`job`/`outbox` write behind `202 Accepted`, then asynchronous relay publication to RabbitMQ. |
| [07-worker-claim.md](07-worker-claim.md) | Sequence diagram | Job claim, lease, heartbeat, and fencing-token recovery, including how a stale worker is rejected after its lease expires. |
| [08-entity-relationship-diagram.md](08-entity-relationship-diagram.md) | ER diagram | Core data model and relationships: users, projects/members, repositories, DAST targets, scans, jobs (fencing tokens and leases), findings, outbox events, notifications, and AI requests. |
| [../api-specification.md](../api-specification.md) | Specification | Resource-oriented REST contract: endpoint catalog and minimum roles, gateway authentication with per-service authorization, idempotency keys, and rate-limit behavior. Migrated to `openspec/specs/api/spec.md`. |
| [../observability.md](../observability.md) | Specification | Structured logging, distributed tracing with end-to-end correlation IDs, and metrics for answering "what happened to this scan?". Migrated to `openspec/specs/observability/spec.md`. |
| [design-docs/observability-grafana-cloud.md](design-docs/observability-grafana-cloud.md) | Operations guide | How traces, metrics and logs reach Grafana Cloud, which tokens go where, and how the dashboards and alert rules are applied. |
| [architecture-gap-work-items.md](architecture-gap-work-items.md) | Gap analysis | Ordered work items mapping each target-architecture capability above to the current (transitional) code, with file/symbol/migration evidence. Migrated to `openspec/changes/architecture-gap-work-items/`. |

## Scope of the logical diagram

The diagram is a **logical decomposition**, not a deployment manifest. It groups the system into four boundaries plus external systems:

- **Public Edge** — the React SPA and the API Gateway (TLS, authentication, rate limiting). The only browser-reachable surface.
- **Trusted Control Plane** — the Identity, Scan, Findings, Notification, and AI services, each with its durable store. The Scan Service is the stateful source of truth (states, leases, reaper); the Findings Service performs idempotent ingest.
- **Messaging** — the transactional outbox, its relay, the broker job queues/DLQ, and domain events that carry work to workers and completion signals to notifications.
- **Restricted Execution Zone** — the horizontally scalable SAST (Semgrep) and DAST (OWASP ZAP) workers. Notes call out their constraints: no database credentials, restricted egress, ephemeral workspaces, resource/time limits, scoped credentials, and DAST SSRF/redirect controls.
- **External systems** — Git providers, authorized DAST targets, Telegram, and the LLM provider.
- **Observability** — metrics, centralized logs, and distributed tracing.

Annotations describe the intended scan lifecycle (`QUEUED → CLAIMED → RUNNING → COMPLETED | FAILED | CANCELLED | TIMED_OUT`), compare-and-set claiming with fencing tokens, lease/heartbeat recovery, and at-least-once delivery with idempotent consumers.

For what is actually implemented and verified today, review **Current implementation status** in the root [`README.md`](../../README.md). For directory layout, deployability, and ownership rules, see [`docs/repository-structure.md`](../repository-structure.md).

## Rendering

The `05`–`07` diagrams are authored in PlantUML; `08-entity-relationship-diagram.md` is a Mermaid `erDiagram`. View the PlantUML diagrams inline on GitHub with a browser plugin, or render them from the command line. GitHub renders the Mermaid ER diagram natively, so no plugin is needed for it.

### In the browser (GitHub)

GitHub does not render PlantUML natively. Install a PlantUML browser plugin from [here](https://github.com/plantuml/plantuml-for-github) so these diagrams render in place when you browse the files on github.com.