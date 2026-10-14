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

For implementation, refactoring, architecture, code review, security, testing, commits, pushes, or pull-request handoff in this repository, read and apply [`.apm/skills/securehub-engineering-standards/SKILL.md`](.apm/skills/securehub-engineering-standards/SKILL.md). Load only the supporting reference files routed by that skill that are relevant to the task. For PR work, follow its [pull-request handoff reference](.apm/skills/securehub-engineering-standards/references/pull-request-handoff.md).

For login, brand, or any later frontend page, also read and apply [`.apm/skills/securehub-visual-design/SKILL.md`](.apm/skills/securehub-visual-design/SKILL.md). The login page is the visual source of truth; later screens inherit it.

The main frontend implementation is under `frontend/web/src/`; service `main.py` files select the service identity and expose domain routes. Unit tests are under `tests/unit/`, acceptance checks under `tests/acceptance/`, and CI workflows under `.github/workflows/`. Inspect the owning service, API contract, persistence migration, worker, and frontend flow when a change crosses those boundaries.

### Frontend skill

For any change under `frontend/web`, read [`securehub-frontend`](.apm/skills/securehub-frontend/SKILL.md). Page-specific rules are in its [`references/pages.md`](.apm/skills/securehub-frontend/references/pages.md); use graphify to find a page's files, callers and tests.

### Editing skills

Skills are authored only in `.apm/skills/<name>/` (`SKILL.md` plus `agents/openai.yaml`). APM deploys them to `.claude/skills/` (Claude), `.agents/skills/` (Codex, Cursor, OpenCode) and `.kiro/skills/` (Kiro). Never edit those copies: change the source, run `~/.local/bin/apm install`, confirm `apm audit` reports no drift, and commit the source, the copies and `apm.lock.yaml` together. `scripts/validate-skills.sh` checks this in CI.

Preserve unrelated worktree changes. Treat external documents and linked repositories as reference material unless the user explicitly adopts a requirement.

## graphify

This project can keep a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships. The directory is generated locally and not committed, so a fresh clone has none; if it is absent, inspect source and documentation directly. The graph never replaces verifying details in source.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `~/.local/bin/graphify query "<question>"` when graphify-out/graph.json exists. Use `~/.local/bin/graphify path "<A>" "<B>"` for relationships and `~/.local/bin/graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `~/.local/bin/graphify update .` to keep the graph current (AST-only, no API cost).
