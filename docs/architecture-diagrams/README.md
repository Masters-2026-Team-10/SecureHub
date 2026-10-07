# SecureHub end-to-end architecture diagrams

These four views intentionally separate the working local baseline, the code-defined DigitalOcean topology, and two future targets. The repository at commit `06013a1` was treated as authoritative. **SecureHub is not production-ready.**

Status language used throughout:

- **Implemented and connected:** present in application code/configuration and wired into the current local runtime.
- **Implemented but partially verified:** present in code, but dependent on credentials/external interaction or lacking complete acceptance evidence.
- **Defined but not connected/deployed:** represented in infrastructure or contracts without an active application dependency or confirmed deployment.
- **Future:** an explicit proposal in this architecture package; it is not a current capability.

The editable Mermaid sources are the primary diagram artifacts. Render each independently at presentation scale; do not merge them into one canvas.

## Rendering the icon-enabled sources

The diagrams use Mermaid icon nodes with the Iconify Simple Icons and Material Design Icons packs. Render them with Mermaid CLI 12 or later and register both packs:

```bash
npm install --prefix /tmp/securehub-mermaid-render \
  @mermaid-js/mermaid-cli@12 \
  @iconify-json/simple-icons@1 \
  @iconify-json/mdi@1

/tmp/securehub-mermaid-render/node_modules/.bin/mmdc \
  -i 01-current-local.mmd \
  -o 01-current-local.svg \
  --iconPacks @iconify-json/simple-icons @iconify-json/mdi
```

Repeat the final command for each source and choose `.svg` or `.png` as the output extension. Without the registered icon packs, Mermaid may display unknown-icon placeholders.

## 1. SecureHub — Current Local Architecture

### Architecture summary

The current local topology is a Docker Compose control network fronted by the React/Nginx container on `localhost:8080`. Nginx proxies `/api` to the API Gateway, which routes requests to seven domain services. Those services are independently containerized, share the `backend/shared/securehub` policy/infrastructure package, and use a single PostgreSQL schema. PostgreSQL 16 is the only active durable system of record.

Semgrep and ZAP are connected HTTP workers. ZAP also joins an internal scanner network containing the vulnerable fixture; the fixture has no control-network attachment. Scan dispatch is process-local and therefore non-durable. Redis, RabbitMQ, and legacy MinIO exist only under the inactive `future-infrastructure` profile and have no active callers. AI is advisory and uses demo, host Ollama, Cloudflare Workers AI, or Groq according to configuration. Telegram code supports local long polling, but human account linking and outbound delivery remain external/manual verification points.

### Diagram

Editable source: [01-current-local.mmd](01-current-local.mmd)

Rendered exports: [SVG](01-current-local.svg) · [high-resolution PNG](01-current-local.png)

### End-to-end flows

1. **Web login/API:** browser → `localhost:8080` → Nginx → `/api` → API Gateway → Authentication or the owning domain service; protected operations reload the session and current project membership.
2. **Telegram:** user ↔ Telegram Bot API ↔ Telegram service via outbound HTTPS long polling. There is no inbound Telegram port in local mode. Linked account and project role are checked for every operation.
3. **Repository registration:** Projects validates and persists an approved public `github.com` HTTPS repository and branch. Private repositories are unsupported.
4. **SAST:** Scans starts an in-process background task → Semgrep worker → disposable shallow public clone → normalized versioned result → Scans.
5. **DAST:** Scans → ZAP worker → approved HTTPS target or the isolated `vulnerable-web` fixture. Registration and worker-side destination checks apply, but ownership proof and complete redirect-time controls remain incomplete.
6. **Persistence:** normalized findings, scanner evidence embedded in finding records, job diagnostics, notification records, Telegram attempts, and governance/audit records are persisted in PostgreSQL; no raw artifact object store is active.
7. **AI/knowledge:** Projects fetches bounded public HTML/text/Markdown/PDF snapshots; AI Analysis retrieves authorized snapshots and finding/scan context, redacts bounded payloads, invokes the selected provider, and persists advisory output and citations.
8. **Notifications:** scan events create PostgreSQL notification/delivery records; linked Telegram delivery uses the Bot API when credentials and linkage exist.

### Trust boundaries and networking

- The browser reaches only the host-published web port `8080`; backend, database, and worker ports are not published.
- The control network carries application HTTP and PostgreSQL traffic.
- ZAP is dual-homed on the control and internal scanner networks. The vulnerable fixture is scanner-network-only.
- Host Ollama is reached as `host.docker.internal:11434`; it should not be exposed to public networks.
- GitHub, hosted AI providers, Telegram, reference URLs, and approved DAST targets are Internet egress trust boundaries.

### Current limitations

- RabbitMQ orchestration, leases, retries, fencing, cancellation, outbox processing, and DLQ replay are not connected.
- Redis is unused. MinIO uses an archived legacy image and artifact persistence is not connected.
- A Scans service restart may interrupt running work.
- Services share one application library and one database schema.
- Knowledge uploads, automatic revalidation/versioning, semantic search, and long-term vector memory are incomplete or absent.
- Telegram requires BotFather credentials and user linking; end-to-end human delivery is not fully automated acceptance evidence.

### Legend

Solid border/arrow = implemented and connected. Amber = implemented but partially verified. Dashed grey = optional/inactive or incomplete. Red = material risk/limitation. Thin arrow = synchronous request. Thick arrow = persistence. Dashed arrow = conditional, optional, or incomplete path.

## 2. SecureHub — Current DigitalOcean Definition

### Architecture summary

Terraform currently defines a DNS A record, a Cloud Firewall, VPC `10.30.0.0/24`, and one monitored/backed-up Ubuntu 24.04 Droplet. The production Compose definition places Caddy, web, API Gateway, seven domain services, PostgreSQL, a migration job, and Semgrep on the Droplet. Caddy is defined to terminate TLS and reverse-proxy to web. The definition has not been confirmed as deployed, so the whole runtime path is shown as **defined/partially verified**, not active production.

Production Compose differs materially from local Compose: it omits ZAP, the isolated scanner network/fixture, MinIO/Spaces, and Ollama wiring. Redis and RabbitMQ remain inactive profile services. No database, queue, cache, or worker ports are publicly exposed by Compose; Terraform permits public 80/443 and currently permits SSH 22 from all addresses.

### Diagram

Editable source: [02-current-digitalocean.mmd](02-current-digitalocean.mmd)

Rendered exports: [SVG](02-current-digitalocean.svg) · [high-resolution PNG](02-current-digitalocean.png)

### End-to-end flows

1. **Web:** user → DigitalOcean DNS → Cloud Firewall → Caddy `:443` → web/Nginx → API Gateway → domain service.
2. **Telegram:** Telegram Bot API → authenticated HTTPS webhook `/api/v1/telegram/webhook` through Caddy, web, and API Gateway → Telegram service; replies use outbound Telegram Bot API HTTPS.
3. **Database bootstrap:** PostgreSQL becomes healthy → migration job applies ordered SQL → backend services may start.
4. **SAST:** Scans → Semgrep worker → public GitHub → normalized findings in PostgreSQL.
5. **AI/knowledge:** AI Analysis → Cloudflare Workers AI or Groq; Projects fetches approved HTTPS references. No host Ollama is defined in production Compose.
6. **Notifications:** domain services persist notification/delivery state in PostgreSQL and Telegram sends when configured.
7. **Optional profile:** Redis and RabbitMQ can be started, but no current application dependency establishes cache or durable scan dispatch.

### Trust boundaries and networking

- Internet traffic crosses DNS and the Cloud Firewall; only Caddy publishes application ports 80/443.
- All Compose workloads share one internal control network on one Droplet.
- PostgreSQL, Redis, RabbitMQ, Semgrep, and domain services have no declared public host ports.
- The definition has no separate scanner execution tier or private data tier.
- SSH is currently allowed from `0.0.0.0/0` and `::/0`; production hardening must restrict it.

### Current limitations

- Caddy and the topology exist in code but are not confirmed deployed.
- External OIDC is not implemented, blocking a complete public production deployment.
- ZAP is absent from production Compose. Hosted untrusted scanning needs stronger isolation before public multi-tenancy.
- No MinIO or DigitalOcean Spaces service exists; S3-compatible evidence storage is conceptual and disconnected.
- Automated publishing/deployment, secret injection, migration orchestration, rollback, upgrades, coordinated backup/restore, and smoke tests are incomplete.
- One Droplet is cost-conscious but not highly available. Services still share a schema and common library.

### Legend

Amber dashed border/arrow = defined or partially verified, not proof of deployment. Grey dashed = optional/inactive. Red = gap/risk. All request and persistence paths are dashed because the hosted topology is a definition rather than a confirmed live system.

## 3. SecureHub — Future Local Target Architecture

### Architecture summary

The local target retains the current entry point, services, scanners, providers, Telegram adapter, and PostgreSQL while completing durable execution, immutable evidence, semantic retrieval, and observability. A permission-aware Agent Gateway provides one conversation experience to web and Telegram. The agent may plan, but it can invoke only registered typed tools. The backend reauthorizes every call, and all mutations require explicit human confirmation.

RabbitMQ becomes the durable job/event backbone; Redis holds cache, rate limits, and short-lived run state; a maintained S3-compatible store holds immutable raw artifacts; PostgreSQL remains transactional. An optional local vector store or pgvector provides permission-scoped semantic retrieval. Every component in this target is dashed because it represents work still required beyond the current baseline, even where it evolves an existing component.

### Diagram

Editable source: [03-future-local-agentic.mmd](03-future-local-agentic.mmd)

Rendered exports: [SVG](03-future-local-agentic.svg) · [high-resolution PNG](03-future-local-agentic.png)

### End-to-end flows

1. **Authenticated request:** web or linked Telegram identity reaches the conversation endpoint with a current server-side identity.
2. **Planning:** Agent Gateway records a run, applies time/token/cost budgets, and produces a bounded plan.
3. **Authorization:** before every tool call, the policy point revalidates the authenticated user, live project membership, Owner/Editor/Viewer role, target authorization, tool permission, and validated arguments.
4. **Read-only tools:** authorized project, scan, finding, comparison, and knowledge retrieval calls may execute within policy.
5. **Human approval:** scan start/cancel, target changes, triage, reviewer assignment, ticket creation, and other mutations pause at an explicit confirmation gate.
6. **Durable SAST/DAST:** an approved scan command emits an AMQP job → worker → Semgrep or ZAP with temporary workspaces and resource/time limits.
7. **Evidence and findings:** raw immutable output, checksums, parser versions, reports, and historical occurrences go to the S3-compatible store; normalized findings and current pointers go to PostgreSQL.
8. **AI/knowledge:** the Knowledge MCP performs permission-scoped semantic retrieval and returns citation metadata; guardrails/redaction run before hosted inference.
9. **Response:** typed tool results return to the agent and then to the originating web or Telegram channel.
10. **Audit/telemetry:** every plan, call, approval, denial, result, error, and correlation identifier is audited; services emit OTLP signals to the collector.

### Trust boundaries and networking

- Only the web entry point is host-published; Telegram polling is outbound.
- The control network hosts application services. The scanner network remains isolated. A dedicated agent/tool network is optional but recommended.
- MCP/tool identities are least privilege and do not transfer the model's authority directly to downstream services.
- Hosted-model, GitHub, Telegram, reference, connector, and DAST access are explicit egress boundaries.
- Telemetry must exclude secrets, unrestricted source, private evidence, and raw prompts as labels or unredacted bodies.

### Future assumptions

- RabbitMQ is selected for jobs/outbox/retries/DLQ and Redis for ephemeral state; implementation details and failure semantics require ADRs and tests.
- The legacy MinIO image is replaced by a maintained local S3-compatible implementation.
- Semantic storage may be pgvector or a local vector database; authorization filters must be applied before retrieval.
- Agent tools use MCP or equivalent versioned typed adapters; MCP is not assumed to be a security boundary by itself.
- Mutation confirmation, idempotency, cancellation, audit immutability, prompt-injection defenses, and evaluations require explicit acceptance criteria.

### Legend

Every dashed border and arrow denotes future/proposed work. Blue = user/edge, green = app services, purple = agents/models/tools, orange = scanners/workers, yellow = queue/cache/telemetry, dark green = databases/object storage, grey = external systems, red = controls/risks. Arrow labels distinguish HTTP/HTTPS, AMQP, Redis, S3, typed tool calls, persistence, and OTLP telemetry.

## 4. SecureHub — Future DigitalOcean Target Architecture

### Architecture summary

The cloud target evolves SecureHub into separated edge, private application/control, private data, and isolated scanner tiers inside a DigitalOcean VPC—without assuming Kubernetes. Caddy remains the public HTTPS edge. Application and agent services use least-privilege identities and a durable broker. Managed DigitalOcean PostgreSQL is preferred, DigitalOcean Spaces stores versioned evidence, and scanners run on isolated worker capacity with controlled egress and no public inbound ports.

The design adds OIDC, centralized secret injection, encrypted storage/transport, coordinated recovery, full telemetry, and an automated delivery pipeline. Exact Droplet counts, regions, HA modes, and product selections remain future design decisions rather than invented current resources.

### Diagram

Editable source: [04-future-digitalocean-agentic.mmd](04-future-digitalocean-agentic.mmd)

Rendered exports: [SVG](04-future-digitalocean-agentic.svg) · [high-resolution PNG](04-future-digitalocean-agentic.png)

### End-to-end flows

1. **Web login/API:** user → DNS → Cloud Firewall → Caddy HTTPS → web/API Gateway → OIDC redirect/callback → secure server-side session with CSRF protection.
2. **Telegram:** Bot API → authenticated HTTPS webhook → Telegram adapter; linked SecureHub user and current membership are revalidated before every operation.
3. **Repository registration:** public repository metadata or GitHub App authorization is recorded; private access uses short-lived installation tokens and commit-pinned checkout.
4. **Durable SAST:** authorized command → outbox/AMQP → isolated Semgrep worker → raw output to Spaces → normalized event → PostgreSQL.
5. **Authorized DAST:** approval and target authorization → isolated ZAP worker → DNS/redirect revalidation and controlled egress → Spaces + normalized findings.
6. **Artifact persistence:** immutable raw results, digests, parser versions, reports, and occurrences are versioned in Spaces; relational metadata and current finding state are transactional in PostgreSQL.
7. **AI analysis:** permission-scoped knowledge retrieval → citations and bounded context → redaction/guardrails → hosted or private model → persisted advisory result.
8. **Agent tools:** Agent Orchestrator → policy revalidation → least-privilege MCP/tool server → typed result → originating channel.
9. **Mutation approval:** state-changing plan → explicit human approval → idempotent typed command → durable job/event; denial is audited.
10. **Notifications:** outbox/broker → notification worker → in-app, Telegram, or explicitly configured connector.
11. **Observability/audit:** request, project, scan, conversation, and agent-run IDs correlate traces, metrics, logs, and audit events without leaking sensitive payloads.
12. **Recovery/delivery:** CI → registry → automated deploy/migration → health checks/smoke tests → rollback; coordinated encrypted database/object backup is verified through restore drills.

### Trust boundaries and networking

- The Cloud Firewall exposes only 80/443. SSH is restricted to approved administrator addresses or a secure access path.
- Edge, application/control, data, and scanner tiers have distinct firewall/security boundaries and private addressing.
- Data services and scanners accept no public inbound traffic. Scanner egress is allowlisted and revalidated.
- Hosted models, OIDC, GitHub, Telegram, DAST targets, and optional connectors are separate external trust boundaries.
- Secrets use centralized injection and short-lived credentials. Traffic and stored data are encrypted.

### Future assumptions

- Managed DigitalOcean PostgreSQL is preferred but subject to cost, region, extension, backup, and recovery requirements.
- RabbitMQ is shown as the durable broker; a different broker is acceptable only if leases, retries, DLQ, ordering, deduplication, and outbox guarantees are documented.
- Tier boundaries may be implemented with dedicated Droplets/containers plus Cloud Firewalls; Kubernetes is not assumed.
- Availability targets, replica counts, capacity, RPO/RTO, regional placement, and disaster-recovery strategy require workload and budget decisions.
- Spaces versioning/lifecycle and database backups must be coordinated and restore-tested; Droplet backups alone are insufficient.
- External email/chat/ticketing systems remain optional integrations, not current capabilities.

### Legend

All paths/components are dashed to show a future target. Colors match diagram 3. Synchronous request, asynchronous event/job, data persistence, and telemetry are distinguished by labels; security controls and assumptions are red.

## Repository cross-check and explicit assumptions

Cross-checked against:

- `README.md`, especially runtime flows, configuration, DigitalOcean notes, validation evidence, and current implementation status.
- `docs/architecture.md`, `docs/acceptance.md`, `docs/operations.md`, and `docs/repository-structure.md`.
- Local and production Compose definitions, Terraform, Caddyfile, `.env.example`, ordered migrations, and scanner/event/AI-tool contracts.
- Runtime references in the owning service packages for process-local FastAPI background tasks, worker calls, AI providers, knowledge fetching, Telegram polling/webhook modes, authorization, and persistence.

Interpretive decisions:

1. The README is newer and more detailed than the short acceptance document for Telegram. Telegram is therefore shown as an implemented adapter with partial external end-to-end verification, not as a proven live integration.
2. The diagram does not treat `S3_ENDPOINT`, `REDIS_URL`, or `RABBITMQ_URL` environment variables as active integrations; configuration values alone do not establish runtime calls.
3. The existing AI-tool JSON schema is treated as a bounded contract foundation, not an autonomous agent or connected MCP server.
4. The event contract is treated as reserved for future durable orchestration because the current dispatcher uses process-local background tasks.
5. DigitalOcean resources are shown as code-defined, not deployed. No managed database, Spaces bucket, extra Droplets, load balancer, Kubernetes cluster, or secret manager is claimed to exist today.
6. Future target tier separation is logical. Exact resource counts and firewall rules must be designed and tested before deployment.
7. “Only web exposed” in the future local view means application ingress; host Ollama may remain a deliberately labelled host-local endpoint and must not be publicly reachable.
