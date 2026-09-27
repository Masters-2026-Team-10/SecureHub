# SecureHub

SecureHub is an application-security orchestration capstone for coordinating static application security testing (SAST), dynamic application security testing (DAST), findings, and security-focused AI assistance.

This repository currently contains an **early local-development baseline**, not the complete production platform described in the project brief. It includes a React interface, a project-scoped API, PostgreSQL schema, infrastructure containers, Semgrep and OWASP ZAP worker images, scanner contracts, a deterministic demo AI response, an isolated vulnerable web fixture, and initial DigitalOcean Terraform definitions.

Important: local Semgrep and ZAP requests are dispatched directly from the Platform process as background tasks and normalized findings are imported into PostgreSQL. Durable RabbitMQ orchestration, leases, retries, artifact storage, and immutable finding occurrences are not implemented. External identity providers, GitHub, Telegram, live model providers, and production deployment automation also remain incomplete. Review [Current implementation status](#current-implementation-status) and [docs/acceptance.md](docs/acceptance.md).

## Repository location

Run all commands from the project root:

```bash
cd /Users/bhaarathan/git_repos/Master_Project_2026
```

Do not change into a separate `securehub/` directory. `securehub` is the command-line entry point in this directory.

## Repository layout

```text
Master_Project_2026/
├── apps/web/                       React and TypeScript web application
├── services/platform/              Current FastAPI browser-facing API
│   └── migrations/                 PostgreSQL initialization schema
├── services/                       Reserved service-boundary directories
├── workers/semgrep/                Semgrep worker image and HTTP adapter
├── workers/zap/                    OWASP ZAP worker image and HTTP adapter
├── fixtures/source/                Intentionally vulnerable source fixture
├── fixtures/vulnerable-web/        Isolated intentionally vulnerable website
├── contracts/                      Scanner, event, and AI-tool contracts
├── infrastructure/local/           Docker Compose environment
├── infrastructure/digitalocean/    Initial Terraform configuration
├── tests/acceptance/                Baseline HTTP acceptance script
├── docs/                            Architecture, operations, and status
└── securehub                        Local command-line entry point
```

The named API containers currently reuse `services/platform`. They are deployment placeholders, not independently implemented microservices. Intended service ownership is documented in [docs/architecture.md](docs/architecture.md).

## Prerequisites

Application runtimes and dependencies run inside containers. Host installations of Java, Node.js, Python, PostgreSQL, Redis, RabbitMQ, MinIO, Semgrep, and ZAP are not required.

You currently need:

- macOS or Linux with a POSIX-compatible shell.
- OpenSSL for generating local secrets.
- Docker Desktop on macOS, or Docker Engine on Linux.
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

## Preflight check

```bash
./securehub doctor
```

This reports the operating system and CPU architecture, OpenSSL availability, Docker client/daemon availability, and project-filesystem disk usage. It currently diagnoses missing prerequisites but does not install them automatically.

## First-time local setup

After Docker is installed and running:

```bash
cd /Users/bhaarathan/git_repos/Master_Project_2026
./securehub setup
```

The command:

1. Confirms Docker and Docker Compose are available.
2. Generates `.env` from `.env.example` if it is missing.
3. Creates local session, internal-service, database, RabbitMQ, and MinIO secrets.
4. Protects the generated file using `umask 077`.
5. Builds and starts the Docker Compose environment.
6. Waits for the Platform health dependency through Compose.
7. Runs the baseline HTTP acceptance script.

Existing `.env` credentials are preserved. Ordinary startup does not regenerate them. The initial build downloads several large images and can take several minutes.

The Compose build, startup, browser endpoint, API endpoint, baseline HTTP acceptance script, real Semgrep fixture scan, and real ZAP fixture scan have been verified on macOS Apple Silicon with Docker Desktop 4.92.0.

### Local components

| Component | Purpose | Host access |
|---|---|---|
| Web | React interface served by Nginx | `http://localhost:8080` |
| Platform | Demo API and authorization facade | Through `/api` on the web container |
| PostgreSQL | Durable baseline records | Internal only |
| Redis | Cache infrastructure | Internal only; not used by the API yet |
| RabbitMQ | Messaging infrastructure | Internal only; durable dispatch is not wired yet |
| MinIO | Evidence infrastructure | Internal only; evidence storage is not wired yet |
| Semgrep worker | Real Semgrep scan and normalized result adapter | Internal only |
| ZAP worker | Real ZAP baseline scan and normalized result adapter | Internal scanner network |
| Vulnerable fixture | Controlled DAST target | Isolated scanner network only |

Named containers also exist for planned Orchestrator, Findings, AI, AI Tools, Notifications, and Telegram boundaries. They currently run the same baseline API image and are not complete independent services.

The local environment currently uses the archived `bitnamilegacy/minio` image because anonymous Quay manifest resolution returned `401` on the verified Docker Desktop setup. This image is no longer maintained and is acceptable only for the isolated local baseline. A maintained, approved S3-compatible image or hosted object store must replace it before deployment.

## Demo access

After successful startup, open <http://localhost:8080>.

| Identity | Role | Current permissions |
|---|---|---|
| `owner@demo.local` | Owner | Read and implemented mutation endpoints |
| `editor@demo.local` | Editor | Read and implemented mutation endpoints |
| `viewer@demo.local` | Viewer | Read-only; scan and comment mutations are rejected |

There is no password field. Selecting an identity causes the UI to send an `X-Demo-User` header. This is local demonstration authentication, not production authentication. If `SECUREHUB_ENV=production` and `DEMO_AUTH_ENABLED=true`, the API refuses to start. Google and Microsoft OIDC are not yet implemented.

## Using the current UI

### Interface map

The light enterprise interface follows the supplied reference screens:

- **Team dashboard:** finding KPI cards, severity chart, recent scans, visible projects, team context, search, notification badge, and Start scan action.
- **Projects:** project cards, role/status indicators, project creation, and project switching.
- **Project workspace:** Overview, Sources, Scans, Findings, and Settings subtabs with an active-project banner.
- **Sources:** approved-source notice, public Git repository connection, authorized repository list, and a disabled ECR panel that explains the missing container-scanner integration.
- **Scans:** source selection, code/website scan selection, scope confirmation, start action, status badges, and scan history.
- **Findings:** filters, finding list, severity and review-state labels, detail panel, remediation guidance, and clearly labelled AI review action.
- **Policies:** enforced source, DAST, repository-execution, AI, and hosted-isolation controls.
- **Integrations:** live configuration status for GitHub, identity, AI, Telegram, and object storage.
- **Reports:** scoped security summary, JSON export, and retest guidance.
- **Settings:** project members, role grants through local invitations, notification preferences, and notification history.

Unavailable external or unimplemented capabilities remain visible but disabled and labelled; the UI does not fabricate successful connections.

### Projects and project-specific access

Open **Projects** to create a workspace or switch the active project. Each project has its own membership, repository registrations, scan requests, findings, and notifications.

An Owner can open **Members** and invite one of the seeded demo identities with an Owner, Editor, or Viewer role. Existing demo identities are granted access immediately, allowing role enforcement to be tested without email delivery. Other addresses remain pending because outbound invitation email and production identity verification are not implemented.

To verify access, sign out and sign back in as the invited demo identity. The project appears only when that identity has a `project_members` record.

### Connect and scan a public GitHub repository

Open **Sources** inside the active project and enter:

- A display name.
- A public HTTPS GitHub clone URL ending in `.git`.
- The branch name, such as `main` or `master`.

Local mode accepts only public `github.com` HTTPS URLs. It does not accept credentials or private repository tokens. The Semgrep worker performs a shallow, single-branch clone into a disposable directory and does not run repository hooks, install commands, build scripts, or tests.

Select **Scan** beside a connected repository, then open **Scans** and refresh until it reaches a terminal status. Imported results appear under **Findings**. The connect-to-scan path was verified using the public OWASP NodeGoat repository.

### Overview

Displays the selected user's role, recorded scan-request count, finding counts, and coverage warnings.

### Scan requests

Open **Scans**, then select:

- **Start Semgrep demo** to record a SAST request for `demo/source`.
- **Start ZAP baseline demo** to record a DAST request for `http://vulnerable-web:3000`.

Both actions return immediately with status `QUEUED`, then the Platform invokes the corresponding worker in a background task. Refresh the screen to observe `RUNNING`, `SUCCEEDED`, `INCOMPLETE`, or `FAILED`. Successful results are normalized into the findings table. This is suitable for controlled local testing but is not durable orchestration: a Platform restart can interrupt work, and RabbitMQ leasing/retry is not connected.

Arbitrary DAST targets are rejected by Platform and worker allowlists. This narrow allowlist is only a baseline control, not a complete production SSRF and authorization policy.

### Findings

The Findings screen reads normalized finding records from PostgreSQL with basic API pagination. Because scanner import is not connected, the normal UI workflow does not populate findings.

### Demo AI

The AI Assistant returns a fixed deterministic explanation, labelled as a demo response. It does not call a model, persist conversations, retrieve evidence, or represent a model-quality evaluation.

## Local command reference

Run all commands from the repository root.

### Start or rebuild

```bash
./securehub local up
```

Creates `.env` when missing, builds images, and starts containers. It does not run acceptance tests; use `setup` or `local test` for that.

### Stop and preserve data

```bash
./securehub local down
```

Stops containers while preserving PostgreSQL, RabbitMQ, and MinIO named volumes.

### Status and logs

```bash
./securehub local status
./securehub local logs
```

`local logs` follows recent logs. Press `Ctrl+C` to stop following; containers continue running.

### Baseline tests

```bash
./securehub local test
```

The automated script checks Platform health, seeded project access, Viewer mutation denial, unauthorized DAST-target rejection, member/integration/notification APIs, and the labelled demo AI response. Real Semgrep and ZAP scans were also executed manually through the browser-facing API and recorded in [docs/acceptance.md](docs/acceptance.md).

### Database backup

```bash
./securehub local backup
```

Creates a compressed PostgreSQL dump such as `backups/db-20260927T071500Z.sql.gz`. MinIO evidence and RabbitMQ state are not included, so this is not a coordinated platform backup.

### Database restore

```bash
./securehub local restore backups/db-20260927T071500Z.sql.gz
```

The command requires typing `yes`. It streams SQL into the existing database and does not first create an empty database or verify object-storage consistency.

### Delete local data

```bash
./securehub local reset
```

After confirmation, this permanently deletes SecureHub's named Docker volumes. It does not remove source files or `.env`.

## Configuration

Local configuration is stored in the Git-ignored `.env` file. Generate it without starting containers using:

```bash
./securehub configure integrations
```

This currently generates the file and prints guidance. It is not an interactive integration wizard and does not validate external accounts.

| Variable | Purpose |
|---|---|
| `SECUREHUB_ENV` | Runtime profile, normally `local` |
| `DEMO_AUTH_ENABLED` | Enables header-based demo identities |
| `SESSION_SECRET` | Generated local session secret |
| `INTERNAL_TOKEN` | Shared baseline worker authorization token |
| `DATABASE_URL` | Platform PostgreSQL connection string |
| `REDIS_URL` | Redis endpoint; currently unused by the API |
| `RABBITMQ_URL` | RabbitMQ endpoint; dispatch currently unused |
| `S3_ENDPOINT`, `S3_BUCKET` | Evidence-store settings; currently unwired |
| `AI_PROVIDER` | `demo` in the baseline |
| `OPENAI_API_KEY` | Reserved; no live adapter exists yet |
| `TELEGRAM_BOT_TOKEN` | Reserved; Telegram is not implemented |
| `PUBLIC_URL` | Browser-facing application URL |

Never commit `.env`, provider credentials, bot tokens, private keys, or secret Terraform variable files.

## DigitalOcean infrastructure

Initial Terraform files in `infrastructure/digitalocean` describe a VPC, one Ubuntu Droplet, firewall, monitoring, backups, and DNS. This is a capstone topology, not a complete or highly available deployment.

The repository also contains `compose.production.yml` and a Caddy configuration that exposes only ports 80/443, provisions HTTPS for `DOMAIN`, and keeps PostgreSQL, Redis, RabbitMQ, and workers on an internal Docker network. Validate the hosted definitions locally with:

```bash
./scripts/validate-deployment.sh
```

This validation has passed. It checks Compose interpolation and Terraform formatting; it does not create resources or prove a deployed environment.

Prepare non-secret variables:

```bash
cp infrastructure/digitalocean/terraform.tfvars.example \
   infrastructure/digitalocean/terraform.tfvars
```

Prefer supplying the token through the environment:

```bash
export TF_VAR_do_token='your-token'
./securehub cloud plan
```

Review the plan carefully because it can describe billable resources and DNS changes.

Only `cloud plan` and `cloud status` currently invoke Terraform. These commands are not implemented as operational workflows:

```text
./securehub cloud deploy
./securehub cloud logs
./securehub cloud backup
./securehub cloud restore
./securehub cloud upgrade
./securehub cloud rollback
```

Do not run `terraform apply` until image publication, secure `.env.cloud` delivery, remote deployment, migrations, backup coordination, and smoke testing have been implemented and reviewed. The hosted profile disables demo authentication, but real OIDC login is not implemented yet; this is a blocker for a usable public deployment.

## Validation performed

The following source-level checks passed:

- POSIX shell syntax validation for `securehub` and the acceptance script.
- Python byte-code compilation for Platform, Semgrep worker, and ZAP worker.
- JSON parsing for contract files.
- Terraform formatting validation.
- `./securehub doctor` on macOS Apple Silicon.

Docker Desktop 4.92.0 was started on macOS Apple Silicon. Images built, the Compose environment started, the UI and API responded through `http://localhost:8080`, the expanded HTTP acceptance script passed, and real Semgrep and ZAP fixture scans reached `SUCCEEDED`. Semgrep produced and imported a normalized command-injection finding. The broader acceptance matrix remains incomplete; see [docs/acceptance.md](docs/acceptance.md).

## Troubleshooting

### Docker is missing or not ready

Install and start Docker, then run:

```bash
docker version
docker compose version
./securehub doctor
```

If Homebrew says `/Applications/Docker.app` already exists while `docker` is not found, do not reinstall it. Open the existing application:

```bash
open -a Docker
```

Wait until Docker Desktop reports that its engine is running, then use `./securehub doctor`. The SecureHub launcher automatically adds Docker Desktop's bundled CLI and credential helpers from `/Applications/Docker.app/Contents/Resources/bin` to its environment, even when Homebrew could not create the `/usr/local/bin` links.

If a previous setup attempt failed with `docker-credential-desktop: executable file not found`, pull or build again with `./securehub setup` after updating the launcher. Partially downloaded Docker layers are reused safely.

### Port 8080 is already in use

Stop the conflicting process if appropriate, or change `8080:80` in `infrastructure/local/compose.yml` to another host port such as `8081:80`.

### A container restarts or fails health checks

```bash
./securehub local status
./securehub local logs
```

Common causes include an invalid `.env`, unavailable container registry, insufficient Docker memory, or database initialization failure.

### Discard a broken local initialization

Only when existing local data can be permanently deleted:

```bash
./securehub local reset
./securehub setup
```

## Current implementation status

### Present

- React/TypeScript dashboard and demo identity selection.
- Current-database project membership checks for implemented endpoints.
- PostgreSQL schema for users, projects, memberships, scan requests, findings, and comments.
- Database-backed member listing, Owner-only local invitations, integration status, notification preferences, and notification history.
- Project creation/switching, project-specific demo access grants, and public GitHub repository registration.
- PostgreSQL, Redis, RabbitMQ, and MinIO containers.
- Locally verified Semgrep and OWASP ZAP execution with normalized findings import.
- Locally verified shallow clone and Semgrep scan of a connected public GitHub repository.
- Restricted local DAST fixture network and target allowlist.
- Versioned scanner, event, and AI-tool schemas.
- Labelled deterministic demo AI response.
- Local lifecycle and PostgreSQL backup/restore commands.
- Initial DigitalOcean Terraform, cloud-init, production Compose, and Caddy HTTPS files.
- Expanded HTTP acceptance assertions and hosted-definition validation.

### Missing or incomplete

- Spring Boot services required by the target architecture.
- Independent service implementations and service-owned databases.
- RabbitMQ dispatch, transactional outboxes, leases, fencing, retries, cancellation, and dead-letter replay.
- Artifact upload, checksum validation, immutable occurrences, current pointers, and retest semantics. Basic normalized result import is present.
- Google/Microsoft OIDC, secure sessions, CSRF protection, invitation delivery/acceptance, and GitHub App integration.
- Live model integration, persisted conversations, authorized tools, citations, and usage accounting.
- Notification delivery and Telegram workflows. In-app preferences/history are present.
- Redis caching and rate-limit behavior.
- Complete reports, auditing, assignment, and triage workflows.
- Coordinated database/object-storage backup and verified restoration.
- Automated cloud publishing, secret injection, deployment, upgrade, rollback, and smoke tests. Caddy TLS configuration is prepared but not deployed.
- Hardened public multi-tenant scanner isolation.
- Full acceptance and credential-based external verification.

Do not describe SecureHub as complete or production-ready until these gaps have implementation and verification evidence.

## Additional documentation

- [Architecture and decisions](docs/architecture.md)
- [Operations and recovery](docs/operations.md)
- [Acceptance evidence and gaps](docs/acceptance.md)
- [DigitalOcean topology notes](infrastructure/digitalocean/README.md)
