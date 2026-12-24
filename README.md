# SecureHub
Telegram Bot: @securehubnusissbot

SecureHub is an application-security orchestration capstone for coordinating static application security testing (SAST), dynamic application security testing (DAST), findings, governance, notifications, and security-focused AI assistance.

This repository currently contains a **working local-development baseline**, not a production-ready hosted platform. It includes database authentication, AWS Cognito sign-in, a React interface, a modular control-plane API, PostgreSQL persistence, public GitHub source registration, Semgrep and OWASP ZAP workers, Ollama/Cloudflare Workers AI/Groq-assisted review, project membership controls, in-app notifications, and a Telegram bot adapter. Initial DigitalOcean definitions are included, but automated deployment is not complete.

Scanner requests now use PostgreSQL-backed jobs and transactional outbox events to reach durable RabbitMQ queues. Workers claim attempts with fencing tokens, renew leases, submit raw JSON evidence and normalized findings, and acknowledge queue messages only after result submission. A recovery role expires abandoned leases and schedules bounded retries; a Findings consumer ingests accepted results idempotently. Raw report JSON is stored in PostgreSQL for now and is not exposed by a public API. MinIO/S3 remains unused pending a team decision. Private GitHub integration, production deployment automation, and native Google/Microsoft/Okta OIDC redirects also remain incomplete; AWS Cognito email/password sign-in, sign-in challenges, password reset, opt-in self sign-up, and Cognito-hosted Google sign-in are implemented. Telegram requires administrator-supplied BotFather credentials. Review [Current implementation status](#current-implementation-status) and [docs/acceptance.md](docs/acceptance.md).

## Contents

- [Repository location](#repository-location)
- [Repository layout](#repository-layout)
- [Contributing and engineering standards](#contributing-and-engineering-standards)
- [Folder and file guide](#folder-and-file-guide)
- [How SecureHub works](#how-securehub-works)
- [Architecture diagrams](#architecture-diagrams)
- [Prerequisites](#prerequisites)
- [Windows local setup](#windows-local-setup)
- [First-time local setup](#first-time-local-setup)
- [Local database login](#local-database-login)
- [Cognito sign-in with AWS](#cognito-sign-in-with-aws)
- [Local testing](#local-testing)
- [Using the current UI](#using-the-current-ui)
- [Feature catalogue](#feature-catalogue)
- [Local data and persistence](#local-data-and-persistence)
- [Local command reference](#local-command-reference)
- [Configuration](#configuration)
- [Local AI (optional)](#local-ai-optional)
- [Telegram delivery and bot interaction](#telegram-delivery-and-bot-interaction)
- [DigitalOcean infrastructure](#digitalocean-infrastructure)
- [Validation performed](#validation-performed)
- [Troubleshooting](#troubleshooting)
- [Current implementation status](#current-implementation-status)

## Repository location

Run all commands from the project root:

```bash
cd /Users/<user>/git_repos/Master_Project_2026/SecureHub
```

Do not use `/Users/<user>/git_repos/ASS_PM`. The local operator CLI lives at `scripts/local_setup/securehub` (and `scripts/local_setup/securehub.ps1` on Windows).

## Repository layout

```text
SecureHub/
├── frontend/web/                   React and TypeScript web application
├── backend/main.py                 Unified control-plane API entrypoint
├── backend/domains/                Domain modules
├── backend/workers/                Background worker roles
├── backend/app/                    Application composition and middleware
├── backend/shared/                 Shared security and persistence primitives
├── backend/alembic/                Alembic migration environment and revision chain
├── services/scanners/semgrep/      Semgrep worker image and HTTP adapter
├── services/scanners/zap/          OWASP ZAP worker image and HTTP adapter
├── fixtures/source/                Intentionally vulnerable source fixture
├── fixtures/vulnerable-web/        Isolated intentionally vulnerable website
├── contracts/                      Scanner, event, and AI-tool contracts
├── infrastructure/local/           Docker Compose environment
├── infrastructure/digitalocean/    Initial Terraform configuration
├── tests/acceptance/                Baseline HTTP acceptance script
├── skills/                           Repository engineering skill and references
├── docs/design-docs/                 Architecture, operations, and structure documentation
├── docs/exec-plans/                  Execution plans and gap work items (migrated to openspec/changes/)
├── CONTRIBUTING.md                  Mandatory contributor workflow and review policy
└── scripts/local_setup/             Local operator CLI (POSIX + PowerShell)
```

Only independently deployable processes have Dockerfiles. See the [repository structure and ownership guide](docs/design-docs/repository-structure.md).

## Contributing and engineering standards

Every contributor and coding agent must follow [CONTRIBUTING.md](CONTRIBUTING.md) and the [SecureHub engineering standards skill](.apm/skills/securehub-engineering-standards/SKILL.md). The standards cover pragmatic SOLID and object-oriented design, Python/FastAPI, TypeScript/React, microservice contracts, secure coding, observability, testing, and [PR handoff](.apm/skills/securehub-engineering-standards/references/pull-request-handoff.md).

Pull requests receive the repository checklist automatically. CI validates that the standards package remains present and complete before continuing to frontend and acceptance stages. Configure the `SecureHub 1 - Build, Test and Acceptance` workflow as a required branch-protection check on `master` so changes cannot merge when CI fails.

Run the standards check locally with:

```bash
./scripts/validate-engineering-standards.sh
```

## Folder and file guide

This section is the starting point for developers deciding where a change belongs. Generated directories such as `node_modules/`, `__pycache__/`, build output, local backups, and Docker volumes are not source code and must not be committed.

### Frontend

| Path | Responsibility |
|---|---|
| `frontend/web/src/main.tsx` | Minimal browser bootstrap. It validates the root element and mounts the React application in strict mode. |
| `frontend/web/src/App.tsx` | Session-aware navigation, project selection, initial data loading, and scoped live refresh. Page implementations live in `features/`. |
| `frontend/web/src/routes.ts` | Central URL construction and matching for project tabs, workspace pages, and scan-result deep links. |
| `frontend/web/src/auth/` | Session context, current-user lookup, sign-in screen, and sign-out. Browser requests use the HttpOnly cookie; no session token is stored in browser storage. |
| `frontend/web/src/api/` | Central HTTP client, authentication response validation, cancellation support, and domain endpoint adapters for authentication, projects, scans, findings, intelligence, and notifications. |
| `frontend/web/src/components/` | Accessible reusable controls and state components, including buttons, data tables, alerts, loading/empty states, status badges, tabs, and modal dialogs. |
| `frontend/web/src/layout/` | Application shell, navigation, top bar, global search, and notification panel components used by `App.tsx`. |
| `frontend/web/src/features/` | Page implementations and types for projects, scan profiles/history, findings, intelligence, reports, integrations, and settings. Code and website scan inputs have separate forms. |
| `frontend/web/src/hooks/` | Shared lifecycle hooks for polling, project selection, and document visibility. |
| `frontend/web/src/types/` | Cross-feature API, session, project, scan, and finding contracts. Feature-only contracts remain inside their feature directory. |
| `frontend/web/tests/unit/` | Vitest and Testing Library setup and behavior-focused frontend unit/component tests. Separate cross-service acceptance tests live in `tests/acceptance/`. |
| `frontend/web/AGENTS.md` | Scoped instructions for frontend contributors and coding agents; links to the authoritative engineering skill. |
| `frontend/web/src/styles/` | Ordered CSS modules for tokens, global rules, layout, components, and responsive breakpoints. `main.tsx` imports them in that order. |
| `frontend/web/index.html` | Browser document shell into which React is mounted. |
| `frontend/web/public/` | Static assets copied into the production frontend bundle. |
| `frontend/web/package.json` | Frontend scripts and JavaScript dependencies. `package-lock.json` pins exact dependency versions for reproducible CI builds. |
| `frontend/web/nginx.conf` | Serves the compiled single-page application and proxies `/api/` requests to the platform API. Browser routes fall back to `index.html`. |
| `frontend/web/Dockerfile` | Multi-stage frontend build followed by the small Nginx runtime image. |

Frontend contributors use `npm ci --ignore-scripts`, `npm run format`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` from `frontend/web/`. CI runs the non-mutating checks before building. For hot reload, first start the local stack with `./scripts/local_setup/securehub local up`, then run `npm run dev` from `frontend/web/` and open <http://127.0.0.1:5173>; Vite proxies `/api` to the stack on port 8080. The Docker-served site remains <http://localhost:8080>.

React Router provides direct project/page links and browser back/forward navigation. The active project is taken from `/projects/:projectId/...`; `?scan=<scan-id>` selects one scan's findings. `/login` is used for unauthenticated requests, and unknown addresses show a not-found message. The browser authenticates using an HttpOnly session cookie; application or provider credentials must never be stored in `localStorage`. The API client sends that cookie with each request. Initial project data loads once; live refresh requests scans, findings, notifications, and dashboard counts. Requests from a project left behind are aborted or ignored before updating the screen.

### Backend services

Domain code remains organized under `backend/domains/<domain>/`, while `backend/main.py` composes those route modules into one platform API deployment. Queue consumers and scanner workers remain separate processes with their own lifecycles.

| Service | Owns |
|---|---|
| `backend/main.py` | Composes domain routes into one platform API and maps browser session credentials to the established route identity header. |
| `authentication/` | Authentication configuration, database login, current-user lookup, logout, session validation, and expiry. |
| `projects/` | Projects, memberships, roles, repository sources, global/project knowledge documents, and integration status. |
| `scans/` | Scanner registry, code/website scan profiles, recurring schedules, authorization checks, job dispatch, live status, and normalized result import. |
| `findings/` | Findings queries, filtering, review comments, dashboards, insights, reports, audit/governance data, and remediation metrics. |
| `ai-analysis/` | Provider selection, AI guardrails, token budgets, finding/scan analysis, citations, and conversational security questions. |
| `notifications/` | In-app inbox, read state, notification preferences, and scan-event delivery records. |
| `telegram/` | SecureHub account linking, Telegram webhook/polling operations, permission-aware commands, conversation context, and message delivery. |

The code keeps domain ownership boundaries while the platform API deploys as one image. Domain modules reuse the `backend/shared/securehub` policy and infrastructure package and one PostgreSQL schema. Scanner execution, scan event processing, recovery, and findings ingestion remain separate worker processes so they retain independent lifecycles.

### Shared backend and database

| Path | Responsibility |
|---|---|
| `backend/shared/securehub/` | Shared HTTP boundary models, authentication/RBAC policy, database access, validation, service clients, redaction, scanner metadata, application composition, and route ownership. Domain route modules remain in their owning services. |
| `backend/pyproject.toml` | Canonical Python project definition: runtime dependencies in `[project].dependencies` and dev dependencies in `[dependency-groups].dev`. |
| `backend/uv.lock` | Locked dependency versions for reproducible `uv sync --frozen` installs. |
| `backend/alembic/` | Alembic migration environment (`alembic.ini`, `env.py`, `script.py.mako`) and the versioned revision chain under `versions/`. Each revision wraps one historical SQL migration verbatim in `op.execute()`. Never edit an already-applied revision; add the next revision. |
| `backend/README.md` | Backend-specific ownership and development notes. |

### Scanner services and test fixtures

| Path | Responsibility |
|---|---|
| `services/scanners/semgrep/worker.py` | RabbitMQ worker that shallow-clones an approved public GitHub branch into a temporary directory, invokes Semgrep, and returns raw plus normalized JSON. |
| `services/scanners/semgrep/rules/` | SecureHub-authored JavaScript/TypeScript, Android Java/Kotlin, and iOS Swift/mobile-configuration rules in `securehub/`, plus pinned GitLab SAST rules in `gitlab/` for JavaScript/TypeScript, Python, Java, Go, and C#. Rule scope, provenance, and licenses are recorded in `services/scanners/semgrep/rules/README.md`. |
| `services/scanners/zap/worker.py` | RabbitMQ worker for isolated OWASP ZAP baseline scans, including target and network safety checks and result normalization. |
| `services/scanners/runtime.py` | Shared worker queue loop, lease heartbeat, cancellation polling, and process-group termination. |
| `services/scanners/*/Dockerfile` | Isolated scanner runtime images. Scanner tools do not execute inside the API containers. |
| `fixtures/source/vulnerable.js` | Intentionally vulnerable source used to prove that the SAST path produces a finding. Never copy it into production code. |
| `fixtures/vulnerable-web/` | Isolated intentionally vulnerable web service used by DAST acceptance tests. It is reachable only on the scanner fixture network. |

### Contracts, infrastructure, tests, and documentation

| Path | Responsibility |
|---|---|
| `contracts/scanners/v1.schema.json` | Versioned `ScannerJobRequested` RabbitMQ event. |
| `contracts/scanners/result-v1.schema.json` | Normalized scanner result and finding envelope. New scanner microservices must return this shape. |
| `contracts/scanners/attempt-result-v1.schema.json` | Internal attempt submission, including raw and normalized JSON. |
| `contracts/events/` | Versioned findings-ingestion request and acknowledgement events. |
| `contracts/ai-tools/v1.schema.json` | Bounded AI tool/request contract. |
| `infrastructure/local/compose.yml` | Canonical local topology, including RabbitMQ, outbox relay, recovery role, event consumers, and isolated scanner workers. MinIO remains optional and unused. |
| `infrastructure/digitalocean/` | Terraform, cloud-init, Caddy, and production-Compose starting point. Planning is supported; push-button deployment is not. |
| `tests/unit/test_platform.py` | Fast unit/contract/security regression suite used by CI. |
| `tests/acceptance/run.sh` | End-to-end HTTP acceptance checks against a running local stack. |
| `.github/workflows/01-ci.yml` | The CI pipeline for pushes and pull requests: lint, backend validation, database migrations, security scans (Trivy, Semgrep), frontend build, and Docker acceptance, one job per stage. A failing stage stops the pipeline. |
| `.github/workflows/02-grafana-provision.yml` | Validates dashboard and alert JSON on pull requests and applies it to Grafana Cloud after a merge to master. |
| `.github/workflows/03-infrastructure.yml` | OpenTofu plan/apply/destroy for the DigitalOcean Kubernetes environments, with a two-step gated destroy. |
| `.github/workflows/04-release.yml` | Continuous delivery: builds, Trivy-scans and publishes the changed images of a commit, then deploys them to an environment and verifies the release. |
| `scripts/validate-deployment.sh` | Static validation of Compose and DigitalOcean deployment files. |
| `docs/design-docs/architecture-diagrams/README.md` | Current local, current DigitalOcean, and future target architecture diagrams (Mermaid sources with rendered SVG/PNG exports). |
| `docs/design-docs/operations.md` | Startup, monitoring, backup, recovery, and incident-oriented operations. |
| `docs/design-docs/repository-structure.md` | Directory ownership rules and guidance for adding services. |
| `.env.example` | Safe configuration template. Copy to the Git-ignored `.env`; never place real tokens in the template or commit them. |
| `scripts/local_setup/securehub` | macOS/Linux operator CLI for setup, local lifecycle, tests, backup/restore, integration hints, and cloud planning. |
| `scripts/local_setup/securehub.ps1` | Native Windows PowerShell operator CLI for setup, lifecycle, tests, SQL backup/restore, and integration hints. It generates secrets without requiring OpenSSL. |
| `.gitattributes` | Preserves Linux line endings for scripts mounted into containers while retaining native PowerShell line endings on Windows. |

## How SecureHub works

### Runtime request path

```text
Browser -> Nginx (/api proxy) -> Platform API -> domain module -> PostgreSQL
                                                   |-> Semgrep worker -> temporary Git clone
                                                   |-> ZAP worker -> approved web target
                                                   |-> AI provider -> persisted advisory analysis
                                                   `-> notification/Telegram delivery
```

The browser never connects directly to a domain module, scanner, database, or AI provider. Nginx sends API requests to the platform app, which composes domain routes in one process. Session validation and project membership are applied server-side on every protected request. Internal API calls require a separate bearer secret.

### Authentication and authorization flow

1. The user submits an email and password to the Authentication service through the gateway.
2. Password hashes are verified in PostgreSQL; plaintext passwords are not stored.
3. SecureHub creates an opaque random session token and stores only its SHA-256 digest, expiry, and last-used timestamp.
4. Every project request resolves the session and reloads the current project membership. Viewer, Editor, and Owner permissions are enforced by the API, not merely by hidden buttons.
5. Sign out revokes the server-side session. Telegram separately maps a Telegram account to a SecureHub user and performs the same project permission check before returning data or taking an allowed action.

### Repository scan flow (SAST)

1. An Editor or Owner registers an approved public HTTPS GitHub repository and branch in a project.
2. The user creates a code-scan profile or runs it immediately. The Scans service validates membership, source approval, scanner type, and schedule.
3. The Scans service commits a scan request, job snapshot, and outbox event in one PostgreSQL transaction. The outbox relay publishes a persistent RabbitMQ job event.
4. One available Semgrep worker claims the job through an authenticated Scans endpoint. PostgreSQL records the attempt and fencing token; the worker renews its lease while scanning and can observe cancellation requests.
5. The worker submits raw Semgrep JSON and normalized findings. The Scans service stores the attempt evidence, accepts only the current live fencing token, and emits a findings-ingestion event.
6. The Findings consumer inserts findings and an inbox marker atomically, then emits `FindingsIngested`. The Scans event consumer finalizes the scan, records notifications, and can trigger configured AI analysis. Temporary repository files are removed after each attempt.

Private repositories are not yet supported because SecureHub deliberately does not collect personal access tokens in the UI or Telegram. A future GitHub App integration should use short-lived installation tokens and repository-level authorization.

### Website scan flow (DAST)

1. An Editor or Owner creates a separate website profile with the exact HTTPS target and explicitly confirms authorization to test it.
2. SecureHub rejects credentials in URLs and private, loopback, link-local, reserved, or non-HTTPS Internet targets. The controlled local fixture is the only local HTTP exception.
3. The DAST worker claims the RabbitMQ job, revalidates the destination, and runs a baseline scan from its isolated scanner network with a private per-attempt report directory.
4. Raw ZAP JSON is saved with the attempt; normalized findings pass through the same idempotent Findings ingestion event as SAST.
5. Manual, daily, weekly, and monthly profiles can be edited, paused, resumed, or run immediately. Scheduling uses UTC.

### Finding, knowledge, and AI flow

Findings retain scanner evidence and the originating scan ID. Authorized users can filter/sort results, comment, assign review work where exposed, and export reports. An AI request builds a fresh bounded prompt from the selected scan/finding, up to the allowed global and project knowledge references, and the applicable guardrails. Global knowledge supersedes a duplicate project reference. Secrets and configured PII patterns are redacted before hosted inference.

AI uses any OpenAI-compatible endpoint (`AI_BASE_URL`, `AI_MODEL`, optional `AI_API_KEY`): a model server on the host locally, a hosted provider in production. When the endpoint is unreachable or the model is missing, AI requests return "AI unavailable". The response is advisory and persisted with model, summary, false-positive assessment, confidence, remediation, verification steps, citations, limitations, and token usage. AI cannot close a finding, grant access, or silently change scan state; human review remains required.

### State, refresh, and failure handling

PostgreSQL is the source of truth for scan requests, jobs, attempts, leases, fencing tokens, retry state, raw JSON evidence, and event processing. RabbitMQ delivers work but does not decide which result is authoritative. A worker result is accepted only when its attempt and fencing token are still current; recovery detects expired leases and schedules bounded retries. Cancellation is available through the API; the frontend is unchanged. Scan states include `QUEUED`, `RUNNING`, `RETRY_WAIT`, `PROCESSING_RESULTS`, `SUCCEEDED`, `INCOMPLETE`, `FAILED`, `CANCELLATION_REQUESTED`, and `CANCELLED`. See the [scanner orchestration reference](openspec/specs/scanner-orchestration/spec.md) for exact meanings, table responsibilities, retries, and event recovery.

## Architecture diagrams

SecureHub's architecture documentation is maintained in [`docs/design-docs/architecture-diagrams/README.md`](docs/design-docs/architecture-diagrams/README.md), the entrypoint for current and target diagrams. The current database tables, status meanings, recovery workflow, event flow, and DB-only raw report choice are explained in [`openspec/specs/scanner-orchestration/spec.md`](openspec/specs/scanner-orchestration/spec.md).

### Key considerations behind the diagrams

Documents [13-physical-architecture.md](docs/design-docs/architecture-diagrams/13-physical-architecture.md) (where the target system runs), [14-deployment-diagram.md](docs/design-docs/architecture-diagrams/14-deployment-diagram.md) (which artifacts run where, at what target size), and [15-domain-driven-design.md](docs/design-docs/architecture-diagrams/15-domain-driven-design.md) (bounded contexts and aggregates) describe **target production** on DigitalOcean Kubernetes in `sgp1`. They are not the running preprod: current preprod remains the single-node-pool, one-replica deployment in [12-digitalocean-doks-preprod.md](docs/design-docs/architecture-diagrams/12-digitalocean-doks-preprod.md), with PostgreSQL external (Supabase), Traefik on node ports with a DuckDNS updater, and scanner pods scaling 0–2 by KEDA. Target sizes in 13/14 are hypotheses to be load-tested, not measured results. The full rationale, trade-offs, failure modes, and known inconsistencies between the target diagrams and the current code/charts are in the [architecture package README](docs/design-docs/architecture-diagrams/README.md#key-considerations-decisions-trade-offs-and-failure-modes). In brief:

- **PostgreSQL is the source of truth; RabbitMQ only transports work.** State, leases, fencing tokens, raw evidence, and outbox/inbox rows are durable in PostgreSQL; events are published at-least-once via the transactional outbox and consumed idempotently, so a queue outage delays work instead of losing it.
- **The control plane is a modular monolith; lifecycles that differ run separately.** Domain modules compose into one `platform-api`, while the outbox relay, recovery role, consumers, and scanner workers are separate processes. Bounded contexts in document 15 are modelling boundaries today, not yet separate deployments.
- **Scanners are the threat surface, so they are isolated.** Semgrep and ZAP run in a Restricted Execution Zone with no database credentials, default-deny network policy, allow-listed egress (approved GitHub repositories, authorised DAST targets), and target node-pool separation. SAST never executes repository build/install scripts.
- **Leases and fencing decide authority, not the queue.** A result is accepted only from the current, unexpired attempt; late (`LATE_SUPERSEDED`) and post-cancellation (`CANCELLED_NON_AUTHORITATIVE`) results are kept as evidence but never become findings. Recovery expires abandoned leases and retries up to a bounded attempt count (default 3).
- **Two scaling mechanisms for two bottlenecks.** KEDA scales scanner pods on queue depth (to zero when idle, accepting a cold-start delay); the cluster autoscaler adds nodes for unschedulable pods. The target adds an HPA for the API and a stable load-balancer address in place of preprod's `hostPort` + DuckDNS, plus managed PostgreSQL with point-in-time recovery.
- **Accepted limits are stated, not hidden:** one shared transitional schema couples the contexts; DOKS high availability in one region/datacentre is node-level, not zone-level; raw reports in PostgreSQL `jsonb` grow database/backup size (MinIO/S3 deferred); and AI assistance remains advisory, redacted, budgeted, and human-reviewed, so its failure never blocks or alters authoritative scan state.

> The diagrams describe the intended architecture. Review [Current implementation status](#current-implementation-status) for implementation scope; this change has not been acceptance-tested here.

## Prerequisites

Application runtimes and dependencies run inside containers. Host installations of Java, Node.js, Python, PostgreSQL, Redis, RabbitMQ, MinIO, Semgrep, and ZAP are not required.

You currently need:

- macOS, Linux, or 64-bit Windows 10/11.
- OpenSSL for generating local secrets on macOS/Linux. The Windows launcher uses .NET cryptography and does not require OpenSSL.
- Docker Desktop on macOS/Windows, or Docker Engine on Linux.
- Docker Compose v2, invoked as `docker compose`.
- At least 8 GB of available memory recommended for the complete container set.
- At least 15 GB of free disk space recommended for images and volumes.
- Terraform 1.5 or later only for DigitalOcean planning.

### Install Docker on macOS

Use Docker's official installer, or Homebrew:

```bash
brew install --cask docker
```

Installation can require an administrator password. Start Docker Desktop from Applications, accept any required terms, and wait for the engine to start. Verify it in a new terminal:

```bash
docker version
docker compose version
```

This project does not bypass macOS permissions or silently elevate privileges.

### Install Docker on Linux

Install Docker Engine and the Compose plugin using Docker's instructions for your distribution. Ensure your user can invoke Docker, then run:

```bash
docker version
docker compose version
```

The Linux bootstrap path has not yet been verified on a clean host.

## Windows local setup

Windows is supported through Docker Desktop with the WSL 2 backend and the repository's native `scripts/local_setup/securehub.ps1` launcher. The application containers remain Linux containers; team members do not need Python, Node.js, PostgreSQL, Semgrep, or ZAP installed on Windows.

### 1. Install prerequisites

1. Use 64-bit Windows 10 22H2 or Windows 11 with hardware virtualization enabled.
2. Open **PowerShell as Administrator** and install/refresh WSL when needed:

   ```powershell
   wsl --install
   wsl --update
   ```

3. Restart Windows if requested.
4. Install [Docker Desktop for Windows](https://docs.docker.com/desktop/install/windows-install/). During installation, select the WSL 2 backend.
5. In Docker Desktop, use **Linux containers**, then wait until the engine reports that it is running.
6. Install Git for Windows if the repository is not already present.

### APM, OpenSpec, and Graphify prerequisites

The setup command requires three additional tools that shell out from the APM-deployed skills:

- **apm**: Install the Agent Package Manager following the instructions at <https://microsoft.github.io/apm/quickstart/>
- **openspec**: Install the OpenSpec CLI following the instructions at <https://github.com/Fission-AI/OpenSpec>
- **graphify**: Install the Graphify CLI following the instructions at <https://github.com/Graphify-Labs/graphify>

Verify from a normal, non-administrator PowerShell window:

```powershell
docker version
docker compose version
wsl --status
```

Docker Desktop must have at least 8 GB of memory available for the complete scanner stack. If scans are killed or workers repeatedly restart, increase the WSL/Docker memory limit and restart Docker Desktop.

### 2. Clone and initialize SecureHub

Keep the repository in a short local path such as `C:\src\SecureHub`. Docker bind mounts work from OneDrive, but synchronization, long paths, and controlled-folder protection can make builds slower or deny access.

```powershell
git clone YOUR_REPOSITORY_URL C:\src\SecureHub
Set-Location C:\src\SecureHub
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\local_setup\securehub.ps1 doctor
.\scripts\local_setup\securehub.ps1 setup
```

`-Scope Process` changes policy only for the current PowerShell window. It does not weaken the machine-wide policy. Alternatively, invoke an individual command without changing the current process policy:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\local_setup\securehub.ps1 setup
```

Setup sets `git config --global core.autocrlf input` when Git is still on the Git for Windows default of `true` (see the `apm install` entry under Windows troubleshooting). It then creates the Git-ignored `.env`, prints the generated local Owner password once, runs `apm install` to deploy the APM-managed agent skills from `apm.yml`/`apm.lock.yaml`, applies migrations, builds the Linux containers, starts the application, and runs acceptance checks. Open <http://localhost:8080> after the services are healthy.

### 3. Daily Windows commands

```powershell
# Start or rebuild while preserving data
.\scripts\local_setup\securehub.ps1 local up

# Inspect status or follow logs
.\scripts\local_setup\securehub.ps1 local status
.\scripts\local_setup\securehub.ps1 local logs

# Run acceptance checks
.\scripts\local_setup\securehub.ps1 local test

# Stop containers while preserving the database volume
.\scripts\local_setup\securehub.ps1 local down
```

Press `Ctrl+C` to stop following logs; this does not stop the application. Use `.\scripts\local_setup\securehub.ps1 local reset` only when all local database data can be permanently deleted.

The repository root also has two thin shims that forward to that launcher: `securehub.cmd` (runs from `cmd` and supplies the execution-policy bypass itself) and `securehub.ps1` (kept for older instructions and habits). They accept identical arguments, so `.\securehub.cmd local up` is the shortest Windows form. Keep the implementation in `scripts/local_setup/securehub.ps1`; never edit the shims.

### 4. Optional local AI on Windows

AI is optional. Without an AI endpoint SecureHub still scans and triages, and AI requests report "AI unavailable". To enable local AI, run any OpenAI-compatible model server on the Windows host on port 11434 and make the model named in `AI_MODEL` available on it.

Set these values in `.env`:

```env
AI_BASE_URL=
AI_MODEL=qwen2.5-coder:7b
```

Then run `.\scripts\local_setup\securehub.ps1 local up`. Docker Desktop resolves `host.docker.internal` to the Windows host. If the model server is blocked, allow its private-network access in Windows Defender Firewall; do not expose port 11434 to public networks.

### Windows troubleshooting

- **`/proc/1/comm` or `pg_isready` reports `syntax error: unexpected end of file`:** update `scripts/local_setup/securehub.ps1` to the current version and rerun `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\local_setup\securehub.ps1 local up`. The launcher now invokes `pg_isready` directly in the PostgreSQL container and does not pass nested shell quoting through Windows PowerShell. The already-created database volume and `.env` are preserved.
- **`local up` attaches to PostgreSQL instead of returning to the prompt:** update to the fixed `scripts/local_setup/securehub.ps1` and rerun `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\local_setup\securehub.ps1 local up`. The launcher passes `-d` to Docker Compose, so startup should return to the prompt after the containers start. If an earlier foreground run was interrupted with Ctrl+C, rerunning `local up` restarts PostgreSQL without deleting its database volume.
- **`docker compose ps` says `no configuration file provided`:** use `.\scripts\local_setup\securehub.ps1 local status`. The local stack uses both `infrastructure/compose.yml` and `infrastructure/local/compose.yml` with `--env-file .env` from the repository root.
- **Docker command exists but the engine is unavailable:** start Docker Desktop, confirm it is using Linux containers, and wait for the engine before rerunning `.\scripts\local_setup\securehub.ps1 doctor`.
- **PowerShell says scripts are disabled:** use the process-scoped execution-policy command shown above; administrator access is not required for normal SecureHub commands.
- **`run.sh` contains `^M` or acceptance fails immediately:** run `git add --renormalize .` only in a clean, reviewed worktree, or clone again after this repository's `.gitattributes` is present. Do not blindly commit unrelated normalization changes.
- **`apm install` fails with `Content hash mismatch for addyosmani/web-quality-skills` (or another package):** this is not a supply-chain attack. Git for Windows defaults to `core.autocrlf=true`, so the clone APM makes is converted to CRLF and its hash no longer matches `apm.lock.yaml`. Run `.\scripts\local_setup\securehub.ps1 setup`, or set it directly with `git config --global core.autocrlf input`, then rerun `apm install`. If it still fails, delete APM's cache so it downloads a clean LF copy. Do not run `apm install --update`: it writes CRLF hashes into the lockfile and breaks installs on macOS, Linux and CI. `.\scripts\local_setup\securehub.ps1 doctor` reports the current setting.
- **Port 8080 is already allocated:** find the owner with `Get-NetTCPConnection -LocalPort 8080`, stop the conflicting program, or intentionally change the web port mapping in `infrastructure/local/compose.yml`.
- **Files cannot be shared with Docker:** move the repository outside protected/OneDrive folders or permit the path in Docker Desktop and Windows ransomware-protection settings.
- **A scan runs out of memory:** increase Docker Desktop/WSL memory, run `wsl --shutdown`, restart Docker Desktop, and retry.
- **Antivirus flags the vulnerable fixtures:** the files under `fixtures/` are intentionally vulnerable test samples. Use a narrowly scoped repository exclusion only if approved by your organisation; never disable endpoint protection globally.

## Preflight check

```bash
./scripts/local_setup/securehub doctor
```

This reports the operating system and CPU architecture, OpenSSL availability, Docker client/daemon availability, whether the AI endpoint answers and lists the configured model, whether the `graphify` CLI used by the `Graphify-Labs/graphify/graphify` agent skill is installed, and project-filesystem disk usage. It diagnoses missing prerequisites but does not install them automatically.

## First-time local setup

On macOS, after Docker is installed and running, optionally start an OpenAI-compatible model server on the host (see [Local AI](#local-ai-optional)). It is required for AI features; without it the UI shows AI as unavailable (Windows instructions are above).

Confirm Docker, the AI endpoint, and the model are ready.

The setup command requires three additional tools that shell out from the APM-deployed skills. Ensure they are installed first:

- **apm**: Install the Agent Package Manager following the instructions at <https://microsoft.github.io/apm/quickstart/>
- **openspec**: Install the OpenSpec CLI following the instructions at <https://github.com/Fission-AI/OpenSpec>
- **graphify**: Install the Graphify CLI following the instructions at <https://github.com/Graphify-Labs/graphify>

Then confirm Docker, the AI endpoint, and the model are ready:

```bash
cd /Users/<user>/git_repos/Master_Project_2026/SecureHub
./scripts/local_setup/securehub doctor
```

Then start SecureHub:

```bash
cd /Users/<user>/git_repos/Master_Project_2026/SecureHub
./scripts/local_setup/securehub setup
```

On Windows, use the equivalent PowerShell commands:

```powershell
Set-Location C:\src\SecureHub
.\scripts\local_setup\securehub.ps1 doctor
.\scripts\local_setup\securehub.ps1 setup
```

The command:

1. Confirms Docker and Docker Compose are available.
2. Generates `.env` from `.env.example` if it is missing.
3. Creates local session, internal-service, database, RabbitMQ, scanner-claim, egress-signing, and MinIO secrets.
4. Protects the generated file using `umask 077`.
5. Runs `apm install` to deploy the APM-managed agent skills from `apm.yml`/`apm.lock.yaml`.
6. Builds and starts the Docker Compose environment.
7. Waits for the platform API and worker health dependencies through Compose.
8. Runs the baseline HTTP acceptance script.

First-time setup does not depend on a model: when no model server is running or the model is not available, AI requests report **AI unavailable**. The model server runs on the host while SecureHub reaches it from Docker through `host.docker.internal`. `qwen2.5-coder:7b` is the recommended local model for finding review, false-positive assessment, and remediation guidance; use the smaller `qwen2.5-coder:3b` only on resource-constrained machines. `SCAN_PROVIDER=local` keeps scan execution on SecureHub's local Semgrep and ZAP workers.

Existing `.env` credentials are preserved. Ordinary startup does not regenerate them. The initial build downloads several large images and can take several minutes.

After setup, verify the environment:

```bash
./scripts/local_setup/securehub local status
curl -fsS http://localhost:8080/api/v1/auth/config
./scripts/local_setup/securehub local test
```

Open <http://localhost:8080> only after the platform API and worker dependencies report healthy. If the browser was already open during a rebuild, perform a hard refresh so it loads the latest JavaScript bundle.

The Compose build, startup, browser endpoint, API endpoint, baseline HTTP acceptance script, real Semgrep fixture scan, and real ZAP fixture scan have been verified on macOS Apple Silicon with Docker Desktop 4.92.0.

### Local components

| Component | Purpose | Host access |
|---|---|---|
| Web | React interface served by Nginx | `http://localhost:8080` |
| Platform API | Serves authentication, projects, scans, findings, AI, notifications, and Telegram routes | Through `/api` on the web container |
| Authentication | Database authentication and sessions | Internal only |
| Projects | Projects, members, repositories, references, and integrations | Internal only |
| Scans | Scanner registry, profiles, scheduling, and dispatch | Internal only |
| Findings | Normalized findings, review workflow, metrics, and governance views | Internal only |
| AI Analysis | Provider settings, guardrails, token accounting, and analysis | Internal only |
| Notifications | Notification preferences and inbox | Internal only |
| Telegram | Account linking, authorized conversations, and delivery | Outbound HTTPS to Telegram |
| PostgreSQL | Durable baseline records | Internal only |
| Semgrep worker | Real Semgrep scan and normalized result adapter | Worker network; public egress to approved GitHub repositories |
| ZAP worker | Real ZAP baseline scan and normalized result adapter | Worker network plus isolated local fixture network; public egress to authorized HTTPS targets |
| Vulnerable fixture | Controlled DAST target | Isolated scanner network only |
| Local AI model server (optional) | OpenAI-compatible LLM for false-positive assessment, summaries, remediation, and verification guidance | Host port 11434; called from Docker through `host.docker.internal` |
| Ollama | Free local LLM for false-positive assessment, summaries, remediation, and verification guidance | `http://localhost:11434`; called from Docker through `host.docker.internal` |
The platform API exposes the owned routes from all domain modules in one process. Scan scheduling remains part of the API; outbox relay, lease recovery, scan-event handling, findings ingestion, and scanner execution run as separate worker processes using the platform image where appropriate. These roles share the transitional PostgreSQL schema. RabbitMQ is part of the default stack; Redis and MinIO remain optional and unused. See [repository structure](docs/design-docs/repository-structure.md) and the [logical architecture diagram](docs/design-docs/architecture-diagrams/05-logical-architecture.md).

An optional `future-infrastructure` profile retains the archived `bitnamilegacy/minio` image, but the default local workflow does not start or connect to it. The image is no longer maintained. Scanner reports remain in PostgreSQL while the team decides whether to adopt S3-compatible storage.

## Local database login

After successful startup, open <http://localhost:8080>.

| Identity | Role | Current permissions |
|---|---|---|
| `owner@demo.local` | Owner | Read and implemented mutation endpoints |
| `editor@demo.local` | Editor | Read and implemented mutation endpoints |
| `viewer@demo.local` | Viewer | Read-only; scan and comment mutations are rejected |

The login page accepts an email address and password. All three seeded accounts initially use the password stored as `LOCAL_DEMO_PASSWORD` in the Git-ignored `.env` file. New setup runs generate a random password and print it once. Inspect the local file on the machine when needed; credentials are deliberately not repeated in this README. Change the password before sharing an environment.

Successful login creates a random server-side session whose SHA-256 digest, expiry, and last-use timestamp are stored in PostgreSQL. The browser receives an HttpOnly, SameSite=Lax cookie; its login response does not include the raw token. SecureHub's existing command-line acceptance flow may explicitly request a token with the `X-SecureHub-CLI: 1` header when no browser `Origin` header is present. Sign-out revokes the database session. Project APIs resolve the user from that session and enforce project membership and role.

Set `AUTH_PROVIDER=database` for the local database login. Set `AUTH_PROVIDER=cognito` to authenticate against the project's AWS Cognito user pool while SecureHub's frontend, backend, and PostgreSQL remain local. `AUTH_PROVIDER=okta` reserves the external OIDC mode, but the Okta redirect/callback adapter is not implemented yet and must not be selected for a deployment until completed. For Cognito, see [Cognito sign-in with AWS](#cognito-sign-in-with-aws).

### Project permission matrix

Permissions are evaluated from the current PostgreSQL `project_members` record on every API request. UI visibility is not treated as an authorization control.

| Capability | Viewer | Editor | Owner |
|---|:---:|:---:|:---:|
| View assigned project, scans, findings, sources, people, and reports | Yes | Yes | Yes |
| Export findings and ask project AI chat (answers only, no actions) | Yes | Yes | Yes |
| Configure personal notification preferences and link personal Telegram | Yes | Yes | Yes |
| Add findings comments | No | Yes | Yes |
| Register public GitHub sources, manage scan configurations, confirm DAST authorization, and run or cancel scans | No | Yes | Yes |
| Change review state or assignee | No | Yes | Yes |
| Request new AI analysis for accessible findings/scans | No | Yes | Yes |
| Grant access, remove members, or change roles | No | No | Yes |

Telegram commands independently resolve the linked user and enforce the same current membership: questions need Viewer, and starting a repository scan needs Editor. A project always keeps at least one Owner.

## Cognito sign-in with AWS

SecureHub has two selectable identity providers. `AUTH_PROVIDER=database` uses the local PostgreSQL-backed email/password accounts. `AUTH_PROVIDER=cognito` authenticates with the real AWS Cognito user pool while SecureHub's frontend, backend, and PostgreSQL continue to run locally. Only one provider is active at a time.

Both providers issue the same SecureHub HttpOnly session cookie. After Cognito sign-in, the browser sends the Cognito ID token once to `/api/v1/auth/cognito/session`; SecureHub validates it against the AWS user pool's issuer and signing keys, then exchanges it for a hashed database session. Later API requests use that cookie and the existing PostgreSQL project membership and role checks.

Cognito users are linked to SecureHub users by verified email. Project roles stay in PostgreSQL. New Cognito users get project access only through an invitation; registration alone never grants Owner access. Invitation email delivery is not implemented, so the Owner must tell the invitee which email address to use.

### Configure the AWS user pool

Set the AWS pool and public app client in the root `.env`:

```dotenv
AUTH_PROVIDER=cognito
COGNITO_USER_POOL_ID=ap-southeast-2_XXXXXXXXX
COGNITO_USER_POOL_CLIENT_ID=your-public-app-client-id
```

Use an app client with no client secret and enable the `ALLOW_USER_SRP_AUTH` flow. Configure email as a required, auto-verified attribute; enable self sign-up if users should see **Create an account**; and enable TOTP MFA in the user pool. Cognito sends confirmation and password-reset codes to real email addresses. The web app uses Amplify's default AWS endpoint and SRP flow.

Then rebuild and start the local app:

```powershell
.\scripts\local_setup\securehub.ps1 local up
```

Open <http://localhost:8080>. To exercise the seeded Owner's project access with a real email address, sign in with database auth first and invite that address from project settings. Then switch `AUTH_PROVIDER` to `cognito`, register with the invited email, confirm it from the real inbox, and enroll an authenticator app. On first Cognito sign-in, the pending invitation is accepted and the project role is applied. `owner@demo.local` is a seed-only address and cannot receive AWS confirmation emails.

Both the backend and the Vite development server read the same root `.env`, so there is no second file to keep in sync. To use the Vite development server instead of the Docker-built web app, set `AUTH_PROVIDER=cognito`, `COGNITO_USER_POOL_ID`, and `COGNITO_USER_POOL_CLIENT_ID` in the root `.env`, then restart `npm run dev`. Docker passes the same values into the web build. `frontend/web/.env` is no longer read; if an older checkout still has one, move its Cognito values to the root `.env`. If `AUTH_PROVIDER` is omitted, the web app selects Cognito whenever both pool IDs are present; set `AUTH_PROVIDER=database` to force local login.

Set `AUTH_PROVIDER=database` and rebuild/restart to return to database login. Existing database users, sessions, and memberships stay in PostgreSQL.

| Variable | Purpose |
|---|---|
| `AUTH_PROVIDER` | Selects local `database` auth or AWS `cognito` auth |
| `COGNITO_USER_POOL_ID` / `COGNITO_USER_POOL_CLIENT_ID` | AWS user pool and public app client |

When `AUTH_PROVIDER=cognito`, the login page always offers email/password, self sign-up, and the Google organization button. The pool must allow self sign-up and have Google plus a hosted-UI domain configured, or those paths will fail at Cognito.

### Organization sign-in with Google

When the pool has Google as an identity provider, the login page shows **Continue with your organization** above the email form. It is a real Cognito hosted-UI redirect (`/oauth2/authorize` with `identity_provider=Google`), not a mock: the button leaves SecureHub for Google, and the return trip signs in the same way as email/password. The button appears automatically whenever `AUTH_PROVIDER=cognito`.

In the Cognito console:

1. Add Google as an identity provider on the user pool, with the client ID and secret from the Google Cloud OAuth client, and map the `email` and `email_verified` attributes.
2. Enable **Authorization code grant** on the app client and allow the `openid`, `email`, and `profile` scopes.
3. Add every callback URL the app uses to the app client, each exactly as the browser will send it, including the trailing slash: `http://localhost:8080/` for the Docker web app and `http://127.0.0.1:5173/` for `npm run dev`. A missing callback URL ends the round trip on Cognito's error page before SecureHub sees it.
4. Create the hosted-UI domain if the pool does not have one. The app derives `https://<region><pool-id-without-underscore>.auth.<region>.amazoncognito.com` from `COGNITO_USER_POOL_ID`.

On return, the browser checks the OAuth `state`, exchanges the authorization code for an ID token using its PKCE verifier, strips the callback from the address bar, and posts the ID token once to `/api/v1/auth/cognito/session`. The backend verifies the signature, issuer, audience, expiry, and verified email exactly as it does for password sign-in, so Google users still need an invitation to reach a project. The hosted-UI round trip needs no backend endpoint or secret; the app client must remain public (no client secret).

The email form stays available next to the button, so password accounts keep working. Failed or cancelled round trips return to the sign-in step with a plain message; the address-bar text is never echoed back.

A first sign-in through Google creates the SecureHub user if that verified email is new. Without an invitation the account has no project: the app opens **Projects** with "No projects assigned" rather than a permission error, and the user can create a project there (becoming its Owner) or wait for an Owner to invite the email. A project selected by a previous account is never reused, so switching users cannot leave the console pointing at a project the new user cannot open.

## Local testing

The container acceptance script exercises the seeded database login when `AUTH_PROVIDER=database`. It skips those database-auth checks when another provider is selected. Use the browser steps in [Cognito sign-in with AWS](#cognito-sign-in-with-aws) to test Cognito registration, MFA, and API sessions against the AWS pool.

### Automated checks (no AWS, no Docker)

```powershell
cd frontend\web
npm install          # includes the qrcode.react dependency used for authenticator enrolment
npm test             # unit tests, including Cognito sign-up and TOTP enrolment flows
npm run lint
npm run typecheck
npm run format:check
npm run build
npm run budget
```

Sign-up and authenticator enrolment are covered by mocked-Cognito tests in `tests/unit/cognito.test.ts` and full login-page tests in `tests/unit/LoginPage.test.tsx`; the hosted-UI organization flow is covered by `tests/unit/cognitoOAuth.test.ts`. None of them need an AWS account.

### Running the Cognito flows in a browser

Use either the Docker stack with its web image or the Docker backend with the Vite development server:

```powershell
.\scripts\local_setup\securehub.ps1 setup        # once; or: local up
.\scripts\local_setup\securehub.ps1 local status # wait for healthy services
cd frontend\web
npm install
npm run dev                                      # http://127.0.0.1:5173; /api proxies to 127.0.0.1:8080
```

Two details matter:

- The backend must be running: the login page fetches `/api/v1/auth/config` first and reports "Authentication service is unavailable." without it.
- `AUTH_PROVIDER` and the `COGNITO_*` pool IDs live only in the root `.env`; the backend reads that file directly and Vite reads it in development, while Docker passes the same values into the web build. The ID-token exchange returns a SecureHub cookie, so later API requests use the same server-side session path as database login.

To return to database login, set `AUTH_PROVIDER=database` in the root `.env`, then restart or rebuild the app.

### User pool prerequisites

For self sign-up and authenticator enrolment to succeed against a real pool:

| Pool setting | Required value |
|---|---|
| Self sign-up | Enabled, or "Create an account" reports that it is unavailable |
| Attributes | Email required and auto-verified (confirmation codes are delivered there) |
| Password policy | At least 8 characters; stricter policies surface their real message in the form |
| App client | No client secret; `ALLOW_USER_SRP_AUTH` sign-in flow |
| MFA | Required for authenticator enrolment to appear at first sign-in; Optional for plain sign-in tests |

### Manual test script

| Flow | Steps | Expected |
|---|---|---|
| Self sign-up | Invite a real email from the database-auth Owner first; then "Create an account" → email + password twice → code from the real inbox | Email is confirmed and the invited project role is applied; a signup without an invitation has no project access |
| Authenticator enrolment | New user, MFA required → password → setup step | QR code and `JBSW…` setup key; after scanning and entering the first code, sign-in completes |
| Two-factor sign-in | Sign out, then sign in again | Password, then an authenticator code step |
| Password reset | "Forgot password?" → code → new password | Returns to sign-in with a success notice |
| Forced password change | Admin-created user with a temporary password | "Set a new password" challenge |
| Wrong input | Existing email, wrong code, mismatched passwords | Specific honest messages: account exists, code mismatch, passwords do not match |
| Organization sign-in | **Continue with your organization** → Google account | Back on SecureHub signed in under the Google email; an invited email gets its project role, an uninvited one has no project access |
| Post-sign-in sanity | Open Projects, Scans, and Findings | API calls succeed; a 401 indicates a token or SecureHub-session validation problem |

### Regression check

```powershell
.\scripts\local_setup\securehub.ps1 local test   # containerized acceptance checks (database auth)
```

## Using the current UI

### Feature catalogue

| Area | Available behaviour | Important boundary |
|---|---|---|
| Authentication | Enterprise-styled database or AWS Cognito login (email/password, sign-in challenges, authenticator enrolment, password reset, opt-in self sign-up, and Cognito-hosted Google sign-in), session-backed current user, and sign out. | Microsoft/Okta OIDC screens are configuration placeholders, and native Google OIDC callbacks are not implemented; Google sign-in goes through the Cognito hosted UI. Database sign-up and password reset do not exist. |
| Projects and teams | Create/switch projects; Owners can add existing users, create local users, change roles, and remove access. | Invitation email and forced first-password change are not implemented. |
| Sources | Register approved public GitHub repositories and branches; manage global/project security-reference URLs. | Private Git credentials and GitHub App installation are not implemented. |
| Scan configuration | Separate repository and website profiles; manual/daily/weekly/monthly frequency; run, edit, pause, and resume. | Scheduler execution is local and not backed by durable queue leases. |
| SAST | Disposable shallow clone and real Semgrep execution with normalized findings. | The bundled rules are a baseline, not full language or commercial ruleset coverage. |
| DAST | Authorized-target workflow and real OWASP ZAP baseline execution. | Public target ownership is asserted, not yet verified by a DNS/HTTP challenge. |
| Extensible scanners | Registry-driven scan types and a versioned normalized result contract. | A new scan type still needs a worker image, Compose wiring, and reviewed security policy. |
| Scan history | Filter/sort, live status polling, persisted failure details, finding counts, and scan-specific **View results**. | Old failures created before diagnostic migration `008` may lack a reason. |
| Findings | Filter/sort by text and review state, inspect evidence, comment, review AI guidance, and export/report scoped data. | AI guidance does not automatically accept risk or close findings. |
| AI analysis | Stored finding and completed-scan summaries, false-positive assessment, remediation, verification, citations, and Telegram explanations. Existing recommendations reload automatically; regeneration is explicit. | Only bounded finding context is sent to the configured AI endpoint; model output can be wrong. |
| AI provider | Any OpenAI-compatible endpoint (`AI_BASE_URL`, `AI_MODEL`, optional `AI_API_KEY`); a model server on the host is the local default. Requests return "AI unavailable" when it is unreachable. | Model quality depends on the configured model. |
| AI guardrails | Hosted-AI permission, provider allowlist, secret/PII redaction, confidence threshold, human-review requirement, context cap, request cap, and monthly token budget. | Token counts may be estimated when a provider does not return usage. |
| Insights/governance | Severity/posture summaries, recurrence and remediation metrics, provider inventory, lineage, audit activity, and recommended actions. | Forecasting improves only with sufficient scan history. |
| Notifications | In-app inbox, read-all action, preferences, scan completion/failure events, and delivery records. | Email, Slack, and Teams delivery are not implemented. |
| Telegram | Secure account link, permission-aware projects/scans/findings conversation, preferences, bounded context, and scan notifications. | A BotFather token and a completed user link are required; arbitrary DAST targets remain prohibited from chat. |
| Reports/search | Project-scoped summary, JSON export, global navigation search, and searchable/sortable operational tables. | PDF report generation and a dedicated search index are not implemented. |
| Settings | Project members, invitations and notification preferences (including Telegram linking). | External OAuth flows are not implemented. |

The application favours explicit, honest states: an unavailable integration is disabled or described as incomplete, a zero-finding scan says so, and a failed scan displays its recorded diagnostic instead of routing to unrelated project data.

### Governance and memory safety

SecureHub implements the applicable no-license-cost controls from common AI-governance frameworks: configured-provider inventory, source → scan configuration → scan → finding → AI-analysis lineage counts, duplicate reference prevention, project RBAC, mandatory human review, credential and PII redaction, provider allowlists, confidence thresholds, bounded reference context, monthly token budgets, and project audit logs. These controls are available through the project governance and guardrail APIs and UI.

AI provider calls are bounded and stateless even though SecureHub persists authorized application history. Finding/scan recommendations, user-owned AI conversations, evidence, usage, and audit events are stored in PostgreSQL. A chat request sends only the latest 12 messages plus bounded authorized finding context; analysis requests use at most the configured number of findings and excerpts from five global and five project references. Telegram stores only bounded routing context. API keys remain server-side environment variables.

Local Docker services have explicit memory, process, and CPU limits. Domain API services are limited to 384 MiB, the gateway to 192 MiB, PostgreSQL to 512 MiB, scanner workers to 1 GiB and one CPU, and the web proxy to 128 MiB. Semgrep and ZAP work is isolated in worker containers. Kubernetes sets independent scanner CPU, memory, and temporary-storage requests/limits so a larger deployment can tune them for its repositories.

Free/open capabilities implemented locally include scheduled scans, audit history, recurrence and remediation metrics, provider inventory, lineage, SARIF-compatible scanner normalization foundations, knowledge-reference deduplication, and AI policy enforcement. Jira, ServiceNow, Slack, Teams, SSO group mapping, and hosted ticket/notification flows require external accounts and are intentionally not reported as working integrations.

### Adding another scanner microservice

SAST and DAST use the same registry-driven scan pipeline. To add SCA, secret, container, IaC, or another scanner:

1. Implement an isolated HTTP worker that accepts the internal bearer token and returns `{"outcome":"SUCCEEDED","scanner":"name","findings":[]}`.
2. Add it as a private service in `infrastructure/local/compose.yml`.
3. Put its service URL in `.env`, such as `SCA_WORKER_URL=http://sca-worker:8000`.
4. Add its metadata to `SCANNER_REGISTRY_JSON`, with `targetKind` set to `repository` or `url`.
5. Run `./scripts/local_setup/securehub local up`.

The scan configuration tabs are obtained from this registry automatically. Scheduling, RBAC, approved-target validation, live status, finding normalization, notifications, and AI analysis are shared by every registered scanner.

### AI token budget

Every project has a monthly allowance (`AI_MONTHLY_TOKEN_BUDGET` in `.env`), shown read-only under **AI Guardrails → Controls**. SecureHub displays used and remaining tokens, caps provider output with `AI_MAX_OUTPUT_TOKENS`, estimates the next request's input and reserved output, and rejects it before the monthly budget could be exceeded. Provider-reported usage is stored for the meter; credentials remain server-side.

### Interface map

The light enterprise interface follows the supplied reference screens:

- **Team dashboard:** finding KPI cards, severity chart, recent scans, visible projects, team context, search, notification badge, and Start scan action.
- **Projects:** filterable/sortable project cards, role/status indicators, project creation, and project switching.
- **Project workspace:** Overview, Sources, Scans, Findings, and Settings subtabs with an active-project banner.
- **Sources:** approved-source notice, public Git repository connection, authorized source lists, and a disabled ECR panel that explains the missing container-scanner integration.
- **Scans:** source selection, code/website scan selection, scope confirmation, start action, status badges, and filterable/sortable scan history.
- **Findings:** text, review-state and sort controls, finding list, severity and review-state labels, detail panel, remediation guidance, and clearly labelled AI review action.
- **Service health (platform admins, API only):** `GET /api/v1/platform/service-health` reports the API gateway, backend services, PostgreSQL, RabbitMQ and optional Redis. It is restricted to `PLATFORM_ADMIN_EMAILS`; there is no UI for it.
- **Action messages** such as "Project created" or "Scan queued" appear as toasts that clear themselves after one minute.
- **Intelligence → Insights:** project posture, high-priority work, scan failures, and recommended next actions.
- **Governance → AI Guardrails:** read-only view of the guardrails set in `.env` (credential and PII redaction, mandatory human review, per-request finding limit, confidence threshold and token budget). They cannot be changed from the browser.
- **Reports:** scoped security summary, JSON export, and retest guidance.
- **Settings:** project members, role grants through local invitations, Telegram account linking, notification preferences, and notification history.

Unavailable external or unimplemented capabilities remain visible but disabled and labelled; the UI does not fabricate successful connections.

### Projects and project-specific access

Open **Projects** to create a workspace or switch the active project. Each project has its own membership, repository registrations, scan requests, findings, and notifications.

An Owner can open a project's **Settings → Members and access**, enter an email address, select Owner, Editor, or Viewer, and grant access. Existing database users are added immediately. In database mode, an unknown email creates a local user and returns a one-time temporary password on screen; share it securely. Automated email delivery, password reset, and forced first-login password change remain incomplete.

To verify access, use **Sign out** in the top bar and sign back in as the added user. The project appears only when that identity has a `project_members` record.

### Connect and scan a public GitHub repository

Open **Sources** inside the active project and enter:

- A display name.
- A public HTTPS GitHub clone URL ending in `.git`.
- The branch name. SecureHub fills it with the default branch GitHub reports for that repository, so a `master` repository is not assumed to be `main`; edit it to scan another branch.

Local mode accepts only public `github.com` HTTPS URLs. It does not accept credentials or private repository tokens. The Semgrep worker performs a shallow, single-branch clone into a disposable directory and does not run repository hooks, install commands, build scripts, or tests.

Select **Scan** beside a connected repository, then open **Scans** and refresh until it reaches a terminal status. Imported results appear under **Findings**. The connect-to-scan path was verified using the public OWASP NodeGoat repository.

Reference text is treated as untrusted data, not model instructions. SecureHub requires HTTPS on port 443, revalidates redirect destinations, blocks private, loopback, link-local, and reserved IP addresses, restricts content types, and enforces configured byte and character limits. These are baseline SSRF and prompt-injection safeguards; only add documents you trust, and do not use this feature as a general-purpose URL fetcher.

### Overview

Displays the selected user's role, recorded scan-request count, finding counts, and coverage warnings.

### Scan requests

Open **Scans** and use the separate **Code scanning** or **Website scanning** tab.

- A code-scan configuration selects one approved connected Git repository.
- A website-scan configuration requires a descriptive name, the actual public HTTPS URL, and an explicit confirmation that the user owns or is authorized to test the target.
- Each configuration can be Manual, Daily, Weekly, or Monthly. Recurring schedules use UTC. Weekly values use 1–7 for Monday–Sunday; monthly values are clamped to the last valid day in shorter months.
- **Run now** queues an immediate scan without changing its recurring schedule.
- **Edit** changes the target-independent settings and schedule.
- **Stop future scans** pauses recurring execution without deleting the configuration or past results. **Resume** calculates a new next-run time.

Both actions return immediately with status `QUEUED`. A database outbox publishes the job to RabbitMQ; workers claim with a fencing token and report lease heartbeats. Refresh the screen to observe `RUNNING`, `RETRY_WAIT`, `PROCESSING_RESULTS`, or a terminal state. Raw tool JSON is stored privately in PostgreSQL per attempt; normalized findings are ingested by the Findings service. The API also exposes `POST /api/v1/projects/{project}/scans/{scan_id}/cancel` and `GET /api/v1/projects/{project}/scans/{scan_id}/attempts`; the frontend does not yet use cancellation.

Workers use one-message prefetch and manually acknowledge only after the result API accepts the submission. The recovery role polls expired leases, republishes due retries, and redrives Findings events that lack a committed inbox marker; job claims and event processing remain idempotent if RabbitMQ redelivers. **View results** opens a scan-filtered Findings view. It shows normalized findings or a persisted failure reason.

Website targets must use HTTPS on port 443. SecureHub blocks URLs containing credentials or fragments and rejects private, loopback, link-local, and reserved IP addresses at registration, in the ZAP worker, and again in the egress proxy. This is a baseline SSRF control, not proof of ownership: before public multi-tenant deployment, add DNS/HTTP challenge verification. Never scan a website without explicit authorization.

### Findings

The Findings screen reads normalized finding records from PostgreSQL with basic API pagination. Successful Semgrep and ZAP jobs import normalized findings automatically. Select a finding to review scanner evidence, remediation guidance, comments, and persisted AI analysis. A failed scan may have no findings and therefore no result detail to display.

### AI-assisted false-positive review

Finding and completed-scan analysis uses the configured OpenAI-compatible chat endpoint (`AI_BASE_URL`, `AI_MODEL`, optional `AI_API_KEY`). The actual request determines availability; the optional model-list diagnostic does not block analysis. Providers must support the requested structured JSON schema. The result is persisted with model, status, usage metadata, summary, risk, false-positive assessment, confidence, rationale, remediation, verification steps, limitations, and bounded citations.

Selecting a finding automatically retrieves its newest completed recommendation from PostgreSQL. **Explain with AI** creates the first recommendation. Once one exists, the action is labelled **Regenerate AI recommendation** and deliberately creates a new version; ordinary API requests reuse the newest completed record unless `force=true` is supplied. This avoids repeated token use while retaining previous results for audit history.


The model is advisory. It cannot change finding state, modify code, start scans, or grant access. With a local model server, inference stays on the machine.

## Local data and persistence

PostgreSQL is the current system of record for users, session digests, projects, memberships, invitations, repositories, scan requests, findings, comments, AI analyses, notification preferences, Telegram links, and Telegram delivery attempts. The database runs locally in Docker and is not an external hosted database.

Docker named volumes preserve PostgreSQL state across `./scripts/local_setup/securehub local down`. RabbitMQ and MinIO volumes are also preserved when the optional `future-infrastructure` profile is used. `./scripts/local_setup/securehub local reset` removes project volumes after explicit confirmation. Browser session tokens remain in browser storage until sign-out or expiry; only their SHA-256 digests are stored by the server.

Repository source is cloned into a disposable worker directory for each scan attempt. Raw tool JSON is stored in `scan_attempt_results.raw_report_json`, with a canonical JSON SHA-256 digest and byte size; the public API does not return this raw evidence. Normalized finding evidence remains in the findings table. MinIO/S3 storage is intentionally deferred for team discussion.

Scanner workers do not receive `DATABASE_URL`, the backend `INTERNAL_TOKEN`, or the broker's general account. Each worker has a queue-only RabbitMQ user and a claim-only API credential; a successful claim returns an attempt-scoped credential. Workers have no direct internet route. They use the dedicated egress proxy, which authorizes SAST connections only to GitHub and DAST connections only to the configured HTTPS origin, checks the active lease, resolves DNS itself, rejects non-public IPs, and connects to the validated address. An off-origin redirect is blocked at the proxy and recorded in its logs; the rest of a same-origin scan can continue.

## Database migrations

Schema migrations are handled by [Alembic](https://alembic.sqlalchemy.org/), which records every applied revision in an `alembic_version` table. The revision chain lives at `backend/alembic/versions/` and is run from `backend/`. These manual commands read `DATABASE_URL` from the process environment; the setup script does not export it to your shell. Export it in your shell before running Alembic so child processes inherit it, then copy the `DATABASE_URL` line from `.env` and change its host to `localhost` when running from your shell.

```bash
export DATABASE_URL=postgresql+psycopg://securehub:test@localhost/securehub
cd backend
alembic upgrade head
```

`alembic upgrade head` replaces the old per-file `psql` loop for manual use. It is a no-op when the database is already at the latest revision.

### The one-time `alembic stamp head` step

Any database that was set up before this change — developer volumes, production, or CI databases created from the old `initdb.d` mount — must be marked as already at head **before the first deploy of this change**:

```bash
cd backend
alembic stamp head
```

`alembic stamp head` writes the current head revision to `alembic_version` without running any SQL. Run it once per existing volume. After that, `alembic upgrade head` is a no-op until a new revision is added. Skipping this step on an existing database causes Alembic to attempt to replay revisions whose `ALTER TABLE` and `UPDATE` statements assume objects already exist.

### Compose-managed migrations

Both Compose stacks run migrations automatically for fresh deployments. A `migrate` service starts after `postgres` is healthy and runs `alembic upgrade head` before any application service starts; application services depend on `migrate: condition: service_completed_successfully`, so they never start against an un-migrated database.

```bash
# Local
./scripts/local_setup/securehub local up

# Production
docker compose -f infrastructure/compose.yml -f infrastructure/digitalocean/compose.production.yml up -d
```

## Local command reference

Run project commands from the repository root:

```bash
cd /Users/<user>/git_repos/Master_Project_2026/SecureHub
```

`./scripts/local_setup/securehub` on macOS/Linux and `.\scripts\local_setup\securehub.ps1` on Windows are the supported wrappers around Docker Compose. Both select the same Compose file and `.env`, start the database migration service during startup, and expose matching local lifecycle operations.

For the `doctor`, `setup`, `configure integrations`, and `local` commands below, Windows users replace `./scripts/local_setup/securehub` with `.\scripts\local_setup\securehub.ps1`. Windows database backups use `.sql` files; macOS/Linux backups use `.sql.gz` files. The `cloud` command group currently exists only in the POSIX launcher and remains a planning/placeholder workflow rather than a supported Windows deployment path.

### SecureHub command catalog

| Command | What it does | Data impact |
|---|---|---|
| `./scripts/local_setup/securehub doctor` | Performs read-only prerequisite checks for the operating system, OpenSSL, Docker client/daemon, Compose, AI endpoint/model, `graphify` CLI, and disk space. | None |
| `./scripts/local_setup/securehub setup` | First-time workflow: creates `.env` when absent, generates local secrets, runs `apm install` to deploy agent skills, starts PostgreSQL, applies every SQL migration, builds/starts all containers, and runs acceptance tests. Existing `.env` is preserved. | Creates containers, networks, volumes, and initial database data |
| `./scripts/local_setup/securehub local up` | Normal start/rebuild workflow: creates `.env` only if absent, starts PostgreSQL, reapplies idempotent migrations, builds changed images, and starts the full application. It does not run acceptance tests. | Preserves existing data |
| `./scripts/local_setup/securehub local down` | Stops and removes SecureHub containers and its Compose network. PostgreSQL and any enabled optional-infrastructure named volumes remain. A local AI model server keeps running because it is a host service. | Preserves application data |
| `./scripts/local_setup/securehub local status` | Displays current container state and health, including the platform API, worker, Semgrep, and ZAP health checks. | None |
| `./scripts/local_setup/securehub local logs` | Follows the latest 200 log lines from all Compose services. Press `Ctrl+C` to stop following logs; services continue running. | None |
| `./scripts/local_setup/securehub local test` | Runs the containerized HTTP acceptance script against the active stack. It checks authentication, authorization, SSRF rejection, APIs, AI persistence, notifications, Telegram configuration, webhook rejection, and logout. | Creates and revokes a temporary session and may add AI-analysis records |
| `./scripts/local_setup/securehub local backup` | Creates a timestamped compressed PostgreSQL dump under `backups/`. | Read-only against PostgreSQL; creates a local backup file |
| `./scripts/local_setup/securehub local restore FILE` | Streams a gzip-compressed SQL backup into the existing PostgreSQL database after requiring the user to type `yes`. | Potentially overwrites/conflicts with existing database records |
| `./scripts/local_setup/securehub local reset` | Requires typing `yes`, then stops the stack and deletes its named Docker volumes. Source code and `.env` remain. | **Destructive:** permanently deletes the local database and volume data |
| `./scripts/local_setup/securehub configure integrations` | Creates `.env` if absent and prints which external credentials can be configured. It is not an interactive integration wizard and does not validate credentials. | May create `.env`; otherwise none |
| `./scripts/local_setup/securehub cloud plan` | Runs Terraform initialization without a backend, validates the DigitalOcean configuration, and generates a plan. A provider token and variables are required. | Read-only planning, but may contact DigitalOcean APIs |
| `./scripts/local_setup/securehub cloud status` | Prints outputs from an existing Terraform state. | None |
| `./scripts/local_setup/securehub cloud deploy` | Intentionally exits with an explanation because deployment automation is not implemented. | None |
| `./scripts/local_setup/securehub cloud logs` | Placeholder; exits and directs the operator to the operations documentation. | None |
| `./scripts/local_setup/securehub cloud backup` | Placeholder; coordinated hosted backup is not implemented. | None |
| `./scripts/local_setup/securehub cloud restore FILE` | Placeholder; hosted restore automation is not implemented. | None |
| `./scripts/local_setup/securehub cloud upgrade` | Placeholder; hosted upgrade automation is not implemented. | None |
| `./scripts/local_setup/securehub cloud rollback` | Placeholder; hosted rollback automation is not implemented. | None |

### Common lifecycle sequences

First installation:

```bash
./scripts/local_setup/securehub doctor
./scripts/local_setup/securehub setup
```

`doctor` identifies missing prerequisites. `setup` initializes, starts, and tests SecureHub.

Normal daily start:

```bash
./scripts/local_setup/securehub local up
./scripts/local_setup/securehub local status
```

`local up` brings the application online; `local status` confirms container health.

Stop SecureHub while keeping data:

```bash
./scripts/local_setup/securehub local down
```

Restart later with `./scripts/local_setup/securehub local up`. A local model server runs separately on the host; stop or start it with its own tooling.

Inspect a problem:

```bash
./scripts/local_setup/securehub local status
./scripts/local_setup/securehub local logs
```

Back up before a risky local change:

```bash
./scripts/local_setup/securehub local backup
```

This backs up PostgreSQL, including raw scanner JSON stored in `scan_attempt_results`. RabbitMQ state is not included, so this is not a coordinated full-platform backup. MinIO is currently unused by the scanner workflow.

Restore a specific PostgreSQL backup:

```bash
./scripts/local_setup/securehub local restore backups/db-20260927T071500Z.sql.gz
```

Replace the sample filename with an existing backup. The command requires explicit confirmation and imports into the current database.

Completely discard local application data and rebuild:

```bash
./scripts/local_setup/securehub local reset
./scripts/local_setup/securehub setup
```

Use this only when permanent deletion of local Docker volume data is intended.

### Supporting host and diagnostic commands

| Command | What it does |
|---|---|
| `brew install --cask docker` | Installs Docker Desktop on macOS. It does not start the Docker engine automatically in every environment. |
| `open -a Docker` | Opens the existing Docker Desktop application on macOS. |
| `docker version` | Shows Docker client and server versions and confirms whether the Docker daemon is reachable. |
| `docker compose version` | Confirms that the Compose v2 plugin is available. |
| `brew install ollama` | Installs the optional Ollama runtime on macOS. |
| `brew services start ollama` | Starts Ollama as a macOS background service. |
| `brew services stop ollama` | Stops the Ollama background service. This is separate from stopping SecureHub containers. |
| `ollama pull qwen2.5-coder:7b` | Downloads the configured local model. It consumes approximately 4.7 GB of disk space. |
| `ollama list` | Lists locally downloaded Ollama models. |
| `ollama serve` | Runs Ollama in the foreground, primarily for Linux or manual troubleshooting. Keep that terminal open while SecureHub uses it. |
| `curl -fsS http://localhost:8080/api/v1/auth/config` | Confirms that Nginx and the platform API respond and prints the non-secret authentication mode. `-f` fails on HTTP errors, `-sS` suppresses progress but preserves errors. |
| `./scripts/validate-deployment.sh` | Validates hosted Compose interpolation and Terraform formatting without deploying infrastructure. |

### Direct Docker Compose diagnostics

Use direct Compose commands only for targeted debugging; prefer `./scripts/local_setup/securehub` for normal lifecycle operations.

```bash
docker compose --env-file .env \
  -f infrastructure/compose.yml -f infrastructure/local/compose.yml logs --tail=200 platform
```

Shows the most recent 200 Telegram-adapter log lines and exits.

```bash
docker compose --env-file .env \
  -f infrastructure/compose.yml -f infrastructure/local/compose.yml logs --tail=200 platform semgrep-worker zap-worker
```

Shows recent platform API and scanner-worker logs, which is useful when a scan fails or has no results.

```bash
docker compose --env-file .env \
  -f infrastructure/compose.yml -f infrastructure/local/compose.yml ps
```

Displays services from the local Compose project using the same environment file as SecureHub.

## Configuration

Local configuration is stored in the Git-ignored `.env` file. Generate it without starting containers using:

```bash
./scripts/local_setup/securehub configure integrations
```

This currently generates the file and prints guidance. It is not an interactive integration wizard and does not validate external accounts.

S3-compatible evidence storage is not configured in the environment templates or used by the scanner workflow. Raw scanner JSON is stored in PostgreSQL while the team decides whether to adopt S3 storage.

| Variable | Purpose |
|---|---|
| `SECUREHUB_ENV` | Runtime profile, normally `local` |
| `AUTH_PROVIDER` | `database` for database login or `cognito` to use the configured Cognito pool; only one provider is active at a time |
| `LOCAL_DEMO_PASSWORD` | Initial password assigned to seeded local database users; generated during a new setup |
| `SESSION_HOURS` | Database-session lifetime in hours |
| `SESSION_SECRET` | Generated local session secret |
| `PLATFORM_ADMIN_EMAILS` | Comma-separated platform administrators (for example, service health); local defaults to `owner@demo.local`, while cloud must set this explicitly |
| `INTERNAL_TOKEN` | Internal authorization token used by trusted backend services |
| `SCANNER_SAST_CLAIM_TOKEN`, `SCANNER_DAST_CLAIM_TOKEN` | Separate scanner-only credentials used to claim SAST or DAST jobs |
| `SCANNER_EGRESS_SECRET` | Backend-only signing key for short-lived, per-attempt scanner credentials |
| `DATABASE_URL` | Shared PostgreSQL connection string used by the backend domain services |
| `REDIS_URL` | Redis endpoint; currently unused by the API |
| `RABBITMQ_URL` | General RabbitMQ account used by trusted backend services |
| `RABBITMQ_SAST_PASSWORD`, `RABBITMQ_DAST_PASSWORD` | Separate queue-only RabbitMQ passwords for the two scanner types |
| `SCAN_LEASE_SECONDS` | Worker lease duration; defaults to 60 seconds |
| `SCAN_HARD_DEADLINE_SECONDS` | Maximum lifetime of one scan job; defaults to 600 seconds |
| `SCAN_DISPATCH_RETRY_SECONDS` | Redrive a queued job if no worker claims it; defaults to 300 seconds |
| `SCAN_RECOVERY_INTERVAL_SECONDS` | Recovery-role polling interval; defaults to 10 seconds |
| `SCAN_EVENT_REDRIVE_SECONDS` | Redrive a published Findings event if its consumer inbox marker has not committed; defaults to 300 seconds |
| `RAW_SCAN_REPORT_MAX_BYTES` | Maximum raw JSON report size stored per attempt; defaults to 50 MiB |
| `NORMALIZED_SCAN_RESULT_MAX_BYTES` | Maximum normalized result size stored per attempt; defaults to 50 MiB |
| `AI_MAX_FINDINGS` | Maximum redacted finding records sent in one scan analysis (1–100) |
| `AI_MAX_OUTPUT_TOKENS` | Maximum output reserved and requested for one AI analysis; defaults to 2,000 |
| `AI_AUTO_ANALYZE` | Automatically analyze successful scans with findings; local defaults to `true`, cloud template to `false` pending data-governance approval |
| `AI_REDACT_SECRETS` | Redact likely credentials before AI analysis; defaults to `true` |
| `AI_REDACT_PII` | Redact email addresses and IP addresses before AI analysis; defaults to `true` |
| `AI_REQUIRE_HUMAN_REVIEW` | Require human review before accepting AI conclusions; defaults to `true` |
| `AI_MIN_CONFIDENCE` | Confidence below which an AI result is flagged (0–1); defaults to 0.6 |
| `AI_MONTHLY_TOKEN_BUDGET` | Monthly AI token budget per project (1,000–10,000,000); defaults to 100,000 |
| `AI_BASE_URL` | OpenAI-compatible API base URL; defaults to a model server on the host. Empty or unreachable means AI is unavailable |
| `SCAN_PROVIDER` | Scan execution backend. This baseline supports `local`, which uses the included Semgrep and ZAP workers. |
| `SCAN_PROVIDERS_ALLOWED` | Comma-separated permitted scan backends. Set to `local` for the zero-license-cost configuration. |
| `SCANNER_REGISTRY_JSON` | Optional JSON array describing additional scanner microservices and their repository/URL target kind |
| `AI_MODEL` | Model name offered by the AI endpoint; defaults to `qwen2.5-coder:7b` |
| `AI_API_KEY` | Optional bearer key for a hosted AI endpoint; server-side only |
| `AI_TIMEOUT_SECONDS` | AI generation timeout; defaults to 300 seconds |
| `TELEGRAM_BOT_TOKEN` | BotFather token used only by the server-side Telegram adapter |
| `TELEGRAM_BOT_USERNAME` | Optional bot username; discovered through `getMe` when omitted |
| `TELEGRAM_MODE` | `polling` for local use or `webhook` for an HTTPS deployment |
| `TELEGRAM_WEBHOOK_SECRET` | Random secret verified on every Telegram webhook request |
| `PUBLIC_URL` | Browser-facing application URL |
| `COGNITO_USER_POOL_ID` | Cognito user pool whose ID tokens the authentication service verifies during session exchange |
| `COGNITO_USER_POOL_CLIENT_ID` | Cognito app client ID checked against the ID-token audience |

`COGNITO_USER_POOL_ID` and `COGNITO_USER_POOL_CLIENT_ID` are the only Cognito settings; the web build reads the same two values.

Never commit `.env`, provider credentials, bot tokens, private keys, or secret Terraform variable files.

### Langfuse LLM tracing (optional)

SecureHub can send its AI (LLM) traces to [Langfuse](https://langfuse.com) for observability, alongside the OpenTelemetry traces already shipped to Grafana. Tracing is off by default and never affects the AI request path. To enable it, create a Langfuse project (cloud or self-hosted), copy its API keys from **Settings → API Keys**, and set them in `.env`:

```env
LANGFUSE_PUBLIC_KEY=pk-lf-...
LANGFUSE_SECRET_KEY=sk-lf-...
LANGFUSE_BASE_URL=https://cloud.langfuse.com
```

Point `LANGFUSE_BASE_URL` at your Langfuse Cloud region (`https://cloud.langfuse.com` for EU, `https://us.cloud.langfuse.com` for US, or a self-hosted URL). With these set, every AI analysis and chat turn is recorded as one Langfuse trace: a `generation` per LLM call carrying model name, token usage and cost, nested under a per-request span, with redacted input and output. Leave the keys empty (the default) to keep Langfuse off; set `LANGFUSE_TRACING_ENABLED=false` to force it off even when keys are present. For the Kubernetes deployment (workflow `SecureHub 4 - Release`), set the environment-prefixed GitHub secrets `PREPROD_LANGFUSE_PUBLIC_KEY`/`PREPROD_LANGFUSE_SECRET_KEY` under Settings → Secrets and variables → Actions; `LANGFUSE_BASE_URL` is non-secret configuration in `infrastructure/kubernetes/environments/preprod/values-securehub.yaml`.

### Local AI (optional)

Run any OpenAI-compatible model server on the host, listening on port 11434, and make the model named in `AI_MODEL` (default `qwen2.5-coder:7b`) available on it. Then check it with:

```bash
./scripts/local_setup/securehub doctor
```

`doctor` probes `http://localhost:11434/v1/models` by default; set `AI_HOST_URL` to check a different host address.

Ensure `.env` contains:

```env Sample
AI_BASE_URL=http://host.docker.internal:11434/v1
AI_MODEL=qwen2.5-coder:7b
AI_TIMEOUT_SECONDS=300
AI_AUTO_ANALYZE=true
```

Then run `./scripts/local_setup/securehub local up`. The AI Analysis service calls the host service through `host.docker.internal`. Scan evidence remains on the local machine. Set `AI_AUTO_ANALYZE=false` to analyze only when requested from the finding screen.

Linux users should run the model server with their preferred service manager and set `AI_BASE_URL` to an address reachable from the AI Analysis container; `host.docker.internal` may require an explicit Docker host-gateway mapping on Linux.

### Telegram delivery and bot interaction

#### Administrator setup

Open the official [Telegram BotFather](https://t.me/BotFather), verify the exact username `@BotFather` and Telegram verification badge, and run `/newbot`. Subscription bots, accounts that redirect to `@Manybot`, and accounts that do not respond to `/newbot` are not the official BotFather. Choose a display name and a unique username ending in `bot`.

BotFather returns an API token. Do not send that token through chat, email, screenshots, or source control. Put it only in the Git-ignored `.env` file:

```env
TELEGRAM_BOT_TOKEN=123456789:replace-with-your-real-token
TELEGRAM_BOT_USERNAME=your_securehub_bot
TELEGRAM_MODE=polling
```

`TELEGRAM_BOT_USERNAME` is the username without `@`. It may be left empty because SecureHub can discover it with Telegram's `getMe` endpoint. Restart with:

```bash
./scripts/local_setup/securehub local up
docker compose --env-file .env \
  -f infrastructure/compose.yml -f infrastructure/local/compose.yml logs --tail=100 platform
```

In local `polling` mode, the adapter removes an existing webhook and uses Telegram long polling. Only one running adapter should poll a bot token; otherwise Telegram can report update conflicts.

#### Connect each team member

Each team member must connect their own Telegram account:

1. Sign in to SecureHub using their own account.
2. Open the relevant project and select **Settings → Notification preferences**.
3. Select **Connect Telegram**.
4. SecureHub creates a cryptographically random, single-use link valid for 10 minutes.
5. Open the link in Telegram and select **Start**.
6. Return to SecureHub and refresh the page.
7. Confirm that the page reports **Telegram connected**.
8. Enable **Telegram delivery**, select scan-completion and high-finding preferences, and save.

One Telegram chat links to one SecureHub identity. The same link covers all projects that identity may access, but delivery preferences are saved independently per project. Linking codes are stored only as SHA-256 hashes, expire after 10 minutes, and cannot be reused.

#### Conversation, commands, and authorization

The bot accepts ordinary conversational messages as well as `/projects`, `/scans [project ID]`, `/help`, and `/stop`. Example messages include `Show me the detailed results of the last scan`, `Explain the latest findings in Local Repository Testing`, `Is the last finding likely to be a false positive?`, and `How should the team fix it?`. When AI is available, explanations use it with only the scan and findings the connected user may access. If AI is unavailable, the bot still returns the current structured scan results instead of silently failing.

An Editor or Owner can connect and scan a public GitHub repository conversationally, for example: `Run a code scan for https://github.com/owner/repository in Local Repository Testing`. Include `branch feature/name` to scan a branch other than `main`. The local repository connector accepts public HTTPS GitHub URLs; private repository credentials are not collected in Telegram. Website scans remain restricted to administrator-approved targets and cannot be pointed at arbitrary Internet hosts from chat.

Every message resolves the Telegram chat to a SecureHub user and checks that user's current `project_members` record. Read requests require Viewer access. Connecting a repository and starting a scan require Editor or Owner access. Invalid, inaccessible, and removed projects return access denied without disclosing project data. `/stop` removes the account connection and disables delivery preferences.

Authorization is also checked immediately before queued delivery. Removing a member disables Telegram for that project and permanently fails its pending deliveries, while preserving notifications for projects the user can still access. The bot can read accessible scan information and start approved scan workflows, but it cannot change findings, invite users, alter roles, or modify other project configuration.

Current notification delivery covers persisted SecureHub notifications, including scan completion and scan failure. High-finding delivery is supported by the preference and queue schema, but a dedicated `HIGH_FINDING` event is not yet emitted by the current scanner-import path.

#### Local and DigitalOcean modes

Local mode uses Telegram long polling and requires no inbound port. DigitalOcean uses `TELEGRAM_MODE=webhook`; on adapter startup SecureHub registers `${PUBLIC_URL}/api/v1/telegram/webhook` and authenticates requests with `TELEGRAM_WEBHOOK_SECRET`. `PUBLIC_URL` must be the deployed HTTPS origin. Notifications use a persisted delivery queue with bounded retries, status, and error details.

For DigitalOcean, configure:

```env
TELEGRAM_BOT_TOKEN=replace-with-the-production-bot-token
TELEGRAM_BOT_USERNAME=your_securehub_bot
TELEGRAM_MODE=webhook
TELEGRAM_WEBHOOK_SECRET=replace-with-at-least-32-random-bytes
PUBLIC_URL=https://securehub.example.com
```

The production adapter registers `https://securehub.example.com/api/v1/telegram/webhook`. The hosted origin must have a valid certificate and DNS must point to it before Telegram can deliver updates. Do not reuse a development token if development polling will remain active.

Never paste a bot token into chat, source code, screenshots, or Git. If a token is exposed, revoke it through BotFather and issue a replacement.

## DigitalOcean infrastructure

Initial Terraform files in `infrastructure/digitalocean` describe a VPC, one Ubuntu Droplet, firewall, monitoring, backups, and DNS. This is a capstone topology, not a complete or highly available deployment. The droplet deploy workflows were removed; the supported automated deployment path is the Kubernetes pipeline (`03-infrastructure.yml` provisions the cluster and `04-release.yml` builds, publishes and deploys the images).

The repository also contains `compose.production.yml` and a Caddy configuration that exposes only ports 80/443 and provisions HTTPS for `DOMAIN`. PostgreSQL and trusted backend services stay on the control network. Scanner containers have no direct internet or database route; only the dedicated egress proxy joins an outbound network. The proxy checks the active scan target and resolves each destination before connecting. Validate the hosted definitions locally with:

```bash
./scripts/validate-deployment.sh
```

The script checks Compose interpolation and Terraform formatting; it does not create resources or prove a deployed environment.

Prepare non-secret variables:

```bash
cp infrastructure/digitalocean/terraform.tfvars.example \
   infrastructure/digitalocean/terraform.tfvars
```

`cp` creates an editable Terraform variables file from the committed example. Review and update the copy; do not place API tokens in a file that will be committed.

Prefer supplying the token through the environment:

```bash
export TF_VAR_do_token='your-token'
./scripts/local_setup/securehub cloud plan
```

`export` places the DigitalOcean token in the current shell process environment without writing it into the repository. `cloud plan` initializes Terraform without a remote backend, validates the files, refreshes provider information, and calculates proposed infrastructure changes. It does not apply the plan.

Review the plan carefully because it can describe billable resources and DNS changes.

Only `cloud plan` and `cloud status` currently invoke Terraform. These commands are not implemented as operational workflows:

```text
./scripts/local_setup/securehub cloud deploy
./scripts/local_setup/securehub cloud logs
./scripts/local_setup/securehub cloud backup
./scripts/local_setup/securehub cloud restore
./scripts/local_setup/securehub cloud upgrade
./scripts/local_setup/securehub cloud rollback
```

Do not run `terraform apply` until image publication, secure `.env.cloud` delivery, remote deployment, migrations, backup coordination, and smoke testing have been implemented and reviewed. The hosted profile supports database login and AWS Cognito; the reserved `okta` OIDC mode is not implemented yet and must not be selected for a public deployment.

## Validation performed

The following source-level checks passed:

- POSIX shell syntax validation for `scripts/local_setup/securehub` and the acceptance script.
- PowerShell parser/runtime validation for `scripts/local_setup/securehub.ps1`; CI also executes its help path with `pwsh`.
- Python byte-code compilation for shared backend code, gateway/domain entry points, and scanner workers.
- JSON parsing for contract files.
- Terraform formatting validation.
- `./scripts/local_setup/securehub doctor` on macOS Apple Silicon.

Docker Desktop 4.92.0 was started on macOS Apple Silicon. Images built, the Compose environment started, the UI and API responded through `http://localhost:8080`, the expanded HTTP acceptance script passed, and real Semgrep and ZAP fixture scans reached `SUCCEEDED`. Semgrep produced and imported a normalized command-injection finding. The broader acceptance matrix remains incomplete; see [docs/acceptance.md](docs/acceptance.md).

The Windows launcher has been syntax/runtime checked with PowerShell and uses the same validated Compose topology. A complete Docker Desktop setup-and-scan smoke test on a physical Windows workstation remains required before claiming Windows production parity.

Telegram's `getMe` endpoint accepted the locally configured bot credentials, the polling adapter started without authentication errors, and SecureHub generated a correctly scoped 10-minute link. The token itself was not printed. Completing the link from a human Telegram account and observing a delivered scan notification remain manual external checks.

## Troubleshooting

### Docker is missing or not ready

Install and start Docker, then run:

```bash
docker version
docker compose version
./scripts/local_setup/securehub doctor
```

If Homebrew says `/Applications/Docker.app` already exists while `docker` is not found, do not reinstall it. Open the existing application:

```bash
open -a Docker
```

Wait until Docker Desktop reports that its engine is running, then use `./scripts/local_setup/securehub doctor`. The SecureHub launcher automatically adds Docker Desktop's bundled CLI and credential helpers from `/Applications/Docker.app/Contents/Resources/bin` to its environment, even when Homebrew could not create the `/usr/local/bin` links.

If a previous setup attempt failed with `docker-credential-desktop: executable file not found`, pull or build again with `./scripts/local_setup/securehub setup` after updating the launcher. Partially downloaded Docker layers are reused safely.

### Port 8080 is already in use

Stop the conflicting process if appropriate, or change `8080:80` in `infrastructure/local/compose.yml` to another host port such as `8081:80`.

### A container restarts or fails health checks

```bash
./scripts/local_setup/securehub local status
./scripts/local_setup/securehub local logs
```

Common causes include an invalid `.env`, unavailable container registry, insufficient Docker memory, or database initialization failure.

### Telegram shows “administrator must configure the bot”

Confirm `.env` contains a non-empty `TELEGRAM_BOT_TOKEN`, then rebuild/restart so the environment reaches the Telegram service:

```bash
./scripts/local_setup/securehub local up
./scripts/local_setup/securehub local status
```

Do not print the token while troubleshooting. Each person must still link their own account under Settings → Notifications.

### Connect Telegram opens the wrong bot or does not respond

Confirm `TELEGRAM_BOT_USERNAME` exactly matches the username created by BotFather, without `@`. Check the adapter log:

```bash
docker compose --env-file .env \
  -f infrastructure/compose.yml -f infrastructure/local/compose.yml logs --tail=200 platform
```

If it reports `401 Unauthorized`, revoke the token in BotFather, create a replacement, update `.env`, and restart. If it reports a `409 Conflict`, another process is polling the same bot; stop the other local adapter or webhook deployment. Generate a new SecureHub connection link if the previous link is older than 10 minutes.

### Telegram is connected but messages do not arrive

Verify all of the following:

- Telegram reports connected after refreshing SecureHub.
- **Telegram delivery** is enabled and preferences were saved for that project.
- The user still has a current project membership.
- The relevant event is enabled, such as scan completion.
- The bot has not been blocked or stopped in Telegram.
- The adapter is running and can reach `api.telegram.org`.

Pending deliveries are retried with bounded exponential delay. Removing project access permanently fails pending messages for that project. Re-adding a member does not resurrect previously cancelled deliveries.

### A scan fails or View results has nothing to open

Refresh the Scans page and inspect platform API and worker logs:

```bash
docker compose --env-file .env \
  -f infrastructure/compose.yml -f infrastructure/local/compose.yml logs --tail=200 platform semgrep-worker zap-worker
```

A completed scan may report scanner warnings — files the scanner could not fully parse or rules that timed out. Those stay **Completed** and the scan drawer lists the warning counts, because the scan ran and its findings are usable. `INCOMPLETE` is reserved for error-level scanner problems and says so in the drawer; its findings are still stored. A failed scan may contain no normalized findings, so there is no result detail to display. SAST accepts approved connected GitHub repositories. DAST accepts saved, explicitly authorized public HTTPS targets and retains the isolated `http://vulnerable-web:3000` fixture for baseline acceptance testing.

### Discard a broken local initialization

Only when existing local data can be permanently deleted:

```bash
./scripts/local_setup/securehub local reset
./scripts/local_setup/securehub setup
```

## Current implementation status

### Present

- React/TypeScript dashboard and database-backed sign-in/sign-out.
- Current-database project membership and role checks for implemented endpoints and Telegram requests.
- PostgreSQL schema for users, projects, memberships, scan requests, findings, and comments.
- Database-backed member listing, Owner-only local invitations, integration status, notification preferences, and notification history.
- Project creation/switching, database-backed project access grants, and public GitHub repository registration.
- PostgreSQL and RabbitMQ in the default stack; Redis and MinIO definitions remain optional and unused by scanner evidence storage.
- Locally verified Semgrep and OWASP ZAP execution with normalized findings import.
- Locally verified shallow clone and Semgrep scan of a connected public GitHub repository.
- Restricted local DAST fixture network and target allowlist.
- Versioned scanner, event, and AI-tool schemas.
- Persisted, project-authorized finding and completed-scan AI analyses using any OpenAI-compatible endpoint (a local model server in development).
- Structured AI output for summary, risk, false-positive assessment, confidence, rationale, remediation, verification, limitations, and finding-ID citations. AI never changes review state or starts scans.
- Telegram bot account linking, local polling, hosted webhook registration, project-authorized read commands, delivery preferences, persisted delivery attempts, bounded retries, and revocation checks.
- Local lifecycle and PostgreSQL backup/restore commands.
- Initial DigitalOcean Terraform, cloud-init, production Compose, and Caddy HTTPS files.
- Expanded HTTP acceptance assertions and hosted-definition validation.

### Design blueprint and review-comment audit (29 September 2026)

This assessment compares the running repository with `Design_Implementation_Ideas_Draft_PK.docx` and its 17 review comments. The document is treated as design input, not as proof that a feature exists. **Present** means there is repository implementation and test or local-verification evidence; **Partial** means a usable baseline exists but does not yet meet the full blueprint; **Missing** means no working implementation was found.

| Blueprint capability | Status | Repository evidence and remaining work |
|---|---|---|
| Project workspaces and project-scoped Owner/Editor/Viewer access | Present | Database-backed projects, memberships, role checks, member management, and Telegram authorization are implemented. Owners can change or remove members, addressing review comment 2. |
| Google/Microsoft/Okta identity with provider-attested invitations | Partial | Database login and AWS Cognito sign-in (JWT-verified, with challenges, password reset, opt-in self sign-up, and federated Google through the Cognito hosted UI) work. Native Microsoft/Okta OIDC callbacks, verified-email invitation acceptance, account-linking rules, and OIDC callback CSRF are not implemented; API-level CSRF protection for cookie-authenticated browser requests is implemented. This also leaves review comments 0 and 1 unresolved as product decisions. |
| Public repository registration and Semgrep scanning | Present | A public GitHub HTTPS repository is shallow-cloned into a disposable worker directory and scanned with Semgrep without executing repository code. |
| GitHub App, private repository access, immutable commit snapshot, and access-revocation handling | Missing | There is no GitHub App installation flow or short-lived installation token exchange. Private repositories and commit-pinned checkout are not supported. |
| Approved website targets and ZAP baseline scanning | Partial | Saved, explicitly authorized targets and the local fixture can be scanned with ZAP. Public-site HTTP/DNS challenge verification, approval expiry/versioning, redirect revalidation, and active-scan authorization are not complete. Review comment 16 selects localhost-only DAST for the MVP. |
| Multi-target scan batch and partial-result semantics | Missing | Each request still represents one target. Per-scan durable jobs, retry attempts, lease recovery, fencing, cancellation API, and `INCOMPLETE` results are implemented; multi-target aggregation and `PARTIAL` batch status are not. |
| Live scan status and scan-specific result navigation | Present | Active scans are polled, terminal status is persisted, and **View results** carries the selected scan ID, including zero-finding and failure detail views. |
| Raw scanner reports and attempt lineage | Partial | Raw JSON is saved per attempt in PostgreSQL with a canonical SHA-256 digest and byte size, and accepted findings retain the attempt ID. MinIO/S3, immutable historical finding snapshots, coverage-aware current pointers, and safe re-import remain open. |
| Finding filters, evidence, comments, assignment, and audit | Partial | Filtering, sorting, evidence, project-member assignment, comments, and state-change audit are present. `FALSE_POSITIVE`, Owner-only accepted-risk reasons/review dates, stable cross-run fingerprints, returned/not-observed semantics, and a complete reviewer workflow are missing. Review comments 4, 5, and 12 should be resolved by defining an Editor as the security reviewer while retaining historical occurrences and comments. |
| Stored AI finding/scan recommendations and user chat | Present | Authorized analyses and user-owned conversations are persisted; prior recommendations reload, regeneration is explicit, and bounded context is sent to the configured AI endpoint. This implements the two-way interaction requested in review comments 8 and 9, but remains advisory. |
| Autonomous AI agents | Missing | SecureHub has an AI analyzer, not autonomous agents. No model can independently select or invoke tools, start/cancel scans, add targets, change triage, assign reviewers, create tickets, modify code, or grant access. |
| AI governance and bounded memory | Partial | Provider-neutral OpenAI-compatible endpoint, redaction, confidence threshold, human review, bounded references/messages, token budgets, usage storage, and project audit data exist. Retention enforcement, semantic memory, evaluation suites, per-agent policies, data-residency controls, and encrypted production secret/storage integration remain incomplete. |
| Telegram linking, delivery, questions, and permission checks | Partial | One shared bot supports account linking, polling/webhook modes, authorized scan/finding questions, scan triggers for permitted public repos, preferences, delivery records, bounded retries, and revocation checks. A real end-to-end account delivery remains a manual external verification, and the platform-operator responsibility questioned in review comment 10 is operational rather than a project role. |
| Service separation and durable event workflow | Partial | PostgreSQL outbox/inbox processing, RabbitMQ dispatch, worker leases/fencing, retries, cancellation API, and findings event ingestion are implemented. Backend services still share a Python library and schema; operational DLQ replay and service-owned data boundaries remain future work. |
| Insights, guardrails, schedules, and extensible scanners | Partial | These have working local UI/API foundations, metrics, schedules, and a registry contract. Richer recurrence/SLA forecasting, durable scheduling, and additional scanner workers remain future work. |
| AI-agent and platform observability | Partial | Platform observability is implemented: OpenTelemetry in the browser, API, workers and scanners, one OpenTelemetry Collector that redacts and samples, Grafana Cloud for metrics, logs and traces, correlation IDs and trace context carried through the outbox and RabbitMQ, and dashboards and alert rules kept as JSON and applied by CI (see [docs/design-docs/observability-grafana-cloud.md](docs/design-docs/observability-grafana-cloud.md)). AI-agent telemetry (prompt, model and tool spans, token and budget use, guardrail outcomes) is not implemented yet. |
| Production deployment and recovery | Partial | DigitalOcean Terraform, production Compose, Caddy, local backup/restore, health checks, and resource limits exist. Automated secret injection, deployment/rollback, coordinated PostgreSQL/object backup, restore drills, monitoring, and hardened multi-tenant isolation are incomplete. |

Review comment decisions reflected above are: copy/share invitations for the MVP (comments 14–15), localhost-only DAST for the MVP (comment 16), no assumed Kubernetes platform (comment 17), and Editor acting as the security reviewer once the missing review-state controls are completed (comments 4–5). The database diagram readability request (comment 11), artifact-retention decision (comment 3), and the product decision about external identity/GitHub App scope (comments 0–1) still require follow-up.

### Missing or incomplete

- Fully extracted service-local domain packages and service-owned databases. The current independently deployable services still share a Python application library and PostgreSQL schema.
- Dead-letter review/replay operations, multi-node production RabbitMQ, and service-owned database schemas.
- MinIO/S3 evidence storage, immutable finding occurrences, current pointers, and retest semantics. Raw reports currently remain in PostgreSQL pending a team decision.
- Microsoft/Okta OIDC redirects, native Google OIDC callbacks outside the Cognito hosted UI, invitation delivery/acceptance, and GitHub App integration. Database sessions, AWS Cognito sign-in/sign-up, Cognito-hosted Google sign-in, API authorization, and cookie-based CSRF protection are implemented.
- Long-term semantic conversation memory and autonomous Agentic AI are intentionally not implemented. The current UI and Telegram chatbot share bounded SecureHub data and model-provider functions, but they are advisory assistants rather than an agent orchestrator: the model cannot discover or independently invoke tools. The intended agent should provide one permission-aware conversation experience to both the web UI and Telegram and connect through approved MCP servers or equivalent typed tool adapters for the SecureHub backend, scan management, findings, and notifications/ticketing. It should be able to retrieve authorized project and scan information, compare runs, explain findings, and propose actions. Before every tool call, the backend—not the model—must revalidate the authenticated user, current project membership, role, target authorization, tool permission, and validated parameters. Read operations may run within policy; starting or cancelling scans, adding targets, changing triage, assigning reviewers, creating tickets, or any other state-changing action must use explicit confirmation or a configured human-approval gate. Before agents are enabled, define an approved tool registry, per-agent least-privilege permissions, MCP/service authentication, plan/approval gates, run state and cancellation, idempotency, token/cost/time limits, human escalation, sandboxing, prompt-injection defenses, audit evidence, and repeatable safety/effectiveness evaluations. Telegram retains only bounded routing context; response usage metadata is stored when supplied.
- Platform observability uses OpenTelemetry SDKs, one OpenTelemetry Collector and Grafana Cloud Free (managed metrics, logs and traces) instead of a self-hosted Prometheus/Loki/Tempo/Grafana stack, to keep those services off the single Droplet; the decision and its limits are recorded in `openspec/changes/observability-baseline/`. AI-agent observability is not implemented: it needs request/project/scan/conversation correlation, model/provider latency and errors, redacted prompt/response metadata, tool calls and approval decisions, token/budget consumption, guardrail outcomes, retries and agent run state. Never export raw secrets, repository credentials, unrestricted source, or private finding evidence as labels or logs.
- Email delivery is not implemented. Telegram credentials and link generation have been API-verified; completing a human account link and observing an outbound notification remain manual external checks.
- Redis caching.
- PDF reporting, full assignment queues, exception expiry, and end-to-end ticketing workflows. JSON summaries, audit history, comments, filters, and core review data are present.
- Coordinated database/object-storage backup and verified restoration.
- Automated cloud publishing, secret injection, deployment, upgrade, rollback, and smoke tests. Caddy TLS configuration is prepared but not deployed.
- Hardened public multi-tenant scanner isolation.
- Full acceptance and credential-based external verification.

Do not describe SecureHub as complete or production-ready until these gaps have implementation and verification evidence.

## Additional documentation

- [Logical architecture and trust boundaries](docs/design-docs/architecture-diagrams/05-logical-architecture.md)
- [Operations and recovery](docs/design-docs/operations.md)
- [DigitalOcean topology notes](infrastructure/digitalocean/README.md)
