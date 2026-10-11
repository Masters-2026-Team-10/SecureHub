# SecureHub agent guidance

## Project orientation

SecureHub is a capstone application-security platform for coordinating SAST and DAST scans, findings review, project governance, notifications, and advisory AI analysis. The repository is a working local-development baseline, not a production-ready hosted platform.

The main request path is React/TypeScript in `frontend/web` → Nginx → `backend/services/api-gateway` → the owning domain API → PostgreSQL. Domain APIs are Authentication, Projects, Scans, Findings, AI Analysis, Notifications, and Telegram. Each has its own deployable entry point, but they reuse `backend/shared/securehub` and one PostgreSQL schema; treat them as route and deployment boundaries, not fully extracted services.

PostgreSQL is the active durable system of record. Ordered schema changes live in `backend/database/migrations`; scanner and event payload schemas live in `contracts/`. Read the current implementation status in [README.md](README.md), the ownership map in [docs/design-docs/repository-structure.md](docs/design-docs/repository-structure.md), and architecture documentation from [docs/design-docs/architecture-diagrams/README.md](docs/design-docs/architecture-diagrams/README.md). Architecture diagrams describe logical or target designs; verify capabilities against code and the README before saying they are implemented. `docs/acceptance.md` was removed; acceptance scripts and tests are under `tests/acceptance/`.

## Scanner implementation notes

- Scanner execution uses PostgreSQL-backed jobs and a transactional outbox to publish work through RabbitMQ. PostgreSQL remains authoritative; the broker transports work and events. The outbox relay, recovery role, scanner workers, and Findings event consumer are active parts of the local scanner flow. See [scanner orchestration](docs/design-docs/scanner-orchestration.md) and the [current implementation status](README.md) before changing or describing this flow.
- Do not conflate `scan_requests.status` (public scan lifecycle), `scan_jobs.state` (dispatch/retry/cancellation control), `scan_attempts.state` (one worker run), and `scan_attempt_results` (submitted evidence and acceptance decision). Use the orchestration document for each table's statuses and transitions. Public scan status values include `QUEUED`, `RUNNING`, `RETRY_WAIT`, `PROCESSING_RESULTS`, `SUCCEEDED`, `INCOMPLETE`, `FAILED`, `CANCELLATION_REQUESTED`, and `CANCELLED`.
- The API returns scan status in its existing `status` field; changing the lifecycle may require updating the API contract, frontend `ScanStatus` type, status presentation, and active-scan polling. The frontend does not currently expose a cancel action. Check the relevant API and frontend code before assuming it consumes every lifecycle state.
- Raw Semgrep/ZAP JSON is stored per attempt in PostgreSQL and is not exposed in public API responses. MinIO/S3 is not used for scanner reports. Inspect the worker and scanner-specific docs before changing report paths, retention, or concurrency; each attempt must keep its temporary files isolated and clean them up.
- Scanner and event contracts live under `contracts/`. A schema file documents a contract but does not prove runtime validation; verify the producer, consumer, and tests at the boundary being changed.

## Engineering workflow

For implementation, refactoring, architecture, code review, security, testing, commits, pushes, or pull-request handoff, read and apply the [SecureHub engineering standards](.agents/skills/securehub-engineering-standards/SKILL.md). Load only the supporting reference files routed by that skill. For PR work, follow its [pull-request handoff reference](.agents/skills/securehub-engineering-standards/references/pull-request-handoff.md).

The main frontend implementation is under `frontend/web/src/`; service `main.py` files select the service identity and expose domain routes. Unit tests are under `tests/unit/`, acceptance checks under `tests/acceptance/`, and CI workflows under `.github/workflows/`. Inspect the owning service, API contract, persistence migration, worker, and frontend flow when a change crosses those boundaries.

Preserve unrelated worktree changes. Treat external documents and linked repositories as reference material unless the user explicitly adopts a requirement.

## Graphify

Use Graphify when it is relevant and an initialized graph is available; it is not required for every repository task and does not replace source verification. The generated `graphify-out/` directory is not present by default; do not assume a graph exists.

- When the user types `/graphify`, use the installed Graphify skill or instructions before doing anything else.
- For codebase questions or changes where Graphify can help, first run `graphify query "<question>"` if `graphify-out/graph.json` exists. Use `graphify path "<A>" "<B>"` to trace relationships and `graphify explain "<concept>"` for a focused explanation, then verify relevant details in source.
- If `graphify-out/wiki/index.md` exists, use it for broad navigation. Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review or when scoped queries do not provide enough context.
- Skip Graphify for docs-only or unrelated tasks, when the user asks not to use it, or when the task concerns stale or incorrect graph output. If the graph is absent, inspect source and documentation directly; do not create a graph solely for the task.
- After modifying code, run `graphify update .` only when `graphify-out/` is already initialized.
