# SecureHub
Telegram Bot: @securehubnusissbot

SecureHub is an application-security orchestration capstone for coordinating static application security testing (SAST), dynamic application security testing (DAST), findings, and security-focused AI assistance.

This repository currently contains a **working local-development baseline**, not the complete production platform described in the project brief. It includes database authentication, a React interface, a project-scoped API, PostgreSQL persistence, public GitHub source registration, Semgrep and OWASP ZAP workers, Ollama/OpenAI-assisted finding review, security-reference documents, project membership controls, in-app notifications, and a Telegram bot adapter. Initial DigitalOcean definitions are included but automated deployment is not complete.

Important: local Semgrep and ZAP requests are dispatched directly from the Platform process as background tasks and normalized findings are imported into PostgreSQL. Durable RabbitMQ scan orchestration, leases, retries, artifact storage, and immutable finding occurrences are not implemented. External identity providers, private GitHub integration, and production deployment automation also remain incomplete. Telegram requires administrator-supplied BotFather credentials. Review [Current implementation status](#current-implementation-status) and [docs/acceptance.md](docs/acceptance.md).

## Contents

- [Repository location](#repository-location)
- [Prerequisites](#prerequisites)
- [First-time local setup](#first-time-local-setup)
  - [Windows with PowerShell and Docker Desktop](#windows-with-powershell-and-docker-desktop)
  - [macOS and Linux](#macos-and-linux)
- [Local database login](#local-database-login)
- [Using the current UI](#using-the-current-ui)
- [Local data and persistence](#local-data-and-persistence)
- [Local command reference](#local-command-reference)
- [Configuration](#configuration)
- [Free local AI with Ollama (macOS and Linux)](#free-local-ai-with-ollama-macos-and-linux)
- [Telegram delivery and bot interaction](#telegram-delivery-and-bot-interaction)
- [DigitalOcean infrastructure](#digitalocean-infrastructure)
- [Validation performed](#validation-performed)
- [Troubleshooting](#troubleshooting)
- [Current implementation status](#current-implementation-status)

## Repository location

Open PowerShell, Terminal, or your Linux shell in the checked-out `SecureHub` directory. Commands in this guide assume the repository root is the current working directory.

## Repository layout

```text
SecureHub/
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

Host requirements depend on the workflow for your operating system:

- Windows: Docker Desktop for Windows using its WSL 2 engine with Linux containers enabled. Follow the [Windows setup](#windows-with-powershell-and-docker-desktop).
- macOS or Linux: a POSIX-compatible shell and OpenSSL for the `securehub` wrapper. Follow [macOS and Linux setup](#macos-and-linux).
- Docker Compose v2, invoked as `docker compose`.
- At least 8 GB of available memory recommended for the complete container set.
- At least 15 GB of free disk space recommended for images and volumes.
- Terraform 1.5 or later only for DigitalOcean planning.

### Install Docker Desktop on Windows

Install [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) and use its WSL 2 engine with Linux containers enabled. The PowerShell workflow below does not require opening an Ubuntu terminal. Start Docker Desktop, then verify it from PowerShell with `docker version` and `docker compose version`; `docker version` should show both a client and a server.

Windows setup has not yet been verified in this repository's validation record.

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

This `securehub` wrapper check applies to macOS/Linux. Windows users can verify Docker Desktop with `docker version` and `docker compose version` in the [Windows setup](#windows-with-powershell-and-docker-desktop).

```bash
./securehub doctor
```

This reports the operating system and CPU architecture, OpenSSL availability, Docker client/daemon availability, Ollama service/model status, and project-filesystem disk usage. It diagnoses missing prerequisites but does not install them automatically.

## First-time local setup

Choose the subsection for your host operating system. Both workflows run the application in Docker containers; the setup commands differ by platform.

### Windows with PowerShell and Docker Desktop

Run the following commands from the repository root in PowerShell. Node.js, Python, PostgreSQL, and the scanner tools do not need to be installed on Windows.

Create `.env` from the example if it does not already exist:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

The example file contains placeholders such as `generated`; replace them before starting the containers. Use unique random values for `LOCAL_DEMO_PASSWORD`, `SESSION_SECRET`, `INTERNAL_TOKEN`, and `TELEGRAM_WEBHOOK_SECRET`. Set the database password in `DATABASE_URL` and add `POSTGRES_PASSWORD` with the same value. Do the same for the password in `RABBITMQ_URL` and `RABBITMQ_PASSWORD`. Set `S3_SECRET_KEY` and `MINIO_ROOT_PASSWORD` to the same value. For example, if the database password is `your-random-value`, the relevant settings are:

```dotenv
DATABASE_URL=postgresql://securehub:your-random-value@postgres:5432/securehub
POSTGRES_PASSWORD=your-random-value
```

Keep `.env` private. Leave `AI_PROVIDER=demo` to use the local demo provider without configuring Ollama or an external AI key.

Build and start SecureHub:

```powershell
docker compose --env-file .env -f infrastructure/local/compose.yml up -d --build
```

On a fresh database volume, PostgreSQL applies the SQL files mounted from `services/platform/migrations` during its initial setup. Check container status with:

```powershell
docker compose --env-file .env -f infrastructure/local/compose.yml ps
```

To follow service logs while diagnosing startup, use:

```powershell
docker compose --env-file .env -f infrastructure/local/compose.yml logs -f --tail=200
```

Press `Ctrl+C` to stop following logs; the containers continue running.

Open <http://localhost:8080>. Sign in as `owner@demo.local` with the password set in `LOCAL_DEMO_PASSWORD`.

To stop the services while keeping their data:

```powershell
docker compose --env-file .env -f infrastructure/local/compose.yml down
```

Adding `-v` deletes the local database and other named-volume data. The `securehub` shell wrapper is not used in these PowerShell steps.

### macOS and Linux

The commands in this section use a POSIX-compatible shell and the `securehub` wrapper. Windows users should follow the PowerShell instructions above.

The default `AI_PROVIDER=demo` does not need an external model. If you choose `AI_PROVIDER=ollama`, install Ollama and pull the configured model before continuing. On macOS:

```bash
brew install ollama
brew services start ollama
ollama pull qwen2.5-coder:3b
```

From the repository root, confirm Docker is ready. If using Ollama, this also checks the local service and model:

```bash
./securehub doctor
```

Then start SecureHub:

```bash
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

New `.env` files default to the deterministic `AI_PROVIDER=demo`, so first-time setup does not depend on an external model. To use Ollama, change `AI_PROVIDER=ollama`; the Platform container reaches the host service through `host.docker.internal`. Linux Ollama setup is described in [Free local AI with Ollama](#free-local-ai-with-ollama-macos-and-linux).

Existing `.env` credentials are preserved. Ordinary startup does not regenerate them. The initial build downloads several large images and can take several minutes.

After setup, verify the environment:

```bash
./securehub local status
curl -fsS http://localhost:8080/api/v1/auth/config
./securehub local test
```

Open <http://localhost:8080> only after Platform reports healthy. If the browser was already open during a rebuild, perform a hard refresh so it loads the latest JavaScript bundle.

The Compose build, startup, browser endpoint, API endpoint, baseline HTTP acceptance script, real Semgrep fixture scan, and real ZAP fixture scan have been verified on macOS Apple Silicon with Docker Desktop 4.92.0.

### Local components

| Component | Purpose | Host access |
|---|---|---|
| Web | React interface served by Nginx | `http://localhost:8080` |
| Platform | Project API, database authentication, authorization, scan dispatch, AI coordination, and integration facade | Through `/api` on the web container |
| PostgreSQL | Durable baseline records | Internal only |
| Redis | Cache infrastructure | Internal only; not used by the API yet |
| RabbitMQ | Messaging infrastructure | Internal only; durable dispatch is not wired yet |
| MinIO | Evidence infrastructure | Internal only; evidence storage is not wired yet |
| Semgrep worker | Real Semgrep scan and normalized result adapter | Internal only |
| ZAP worker | Real ZAP baseline scan and normalized result adapter | Internal scanner network |
| Vulnerable fixture | Controlled DAST target | Isolated scanner network only |
| Ollama | Free local LLM for false-positive assessment, summaries, remediation, and verification guidance | `http://localhost:11434`; called from Docker through `host.docker.internal` |
| Telegram adapter | Polls Telegram locally, links users, checks project authorization, and sends queued notifications | Internal only; outbound HTTPS to Telegram |

Named containers also exist for planned Orchestrator, Findings, AI, AI Tools, Notifications, and Telegram boundaries. Telegram has a working adapter loop inside the shared baseline image; the other boundaries are not yet complete independent services.

The local environment currently uses the archived `bitnamilegacy/minio` image because anonymous Quay manifest resolution returned `401` on the verified Docker Desktop setup. This image is no longer maintained and is acceptable only for the isolated local baseline. A maintained, approved S3-compatible image or hosted object store must replace it before deployment.

## Local database login

After successful startup, open <http://localhost:8080>.

| Identity | Role | Current permissions |
|---|---|---|
| `owner@demo.local` | Owner | Read and implemented mutation endpoints |
| `editor@demo.local` | Editor | Read and implemented mutation endpoints |
| `viewer@demo.local` | Viewer | Read-only; scan and comment mutations are rejected |

The login page accepts an email address and password. All three seeded accounts initially use the password stored as `LOCAL_DEMO_PASSWORD` in the Git-ignored `.env` file. New setup runs generate a random password and print it once. Inspect the local file on the machine when needed; credentials are deliberately not repeated in this README. Change the password before sharing an environment.

Successful login creates a random server-side session whose SHA-256 digest, expiry, and last-use timestamp are stored in PostgreSQL. The browser keeps the opaque token and sign-out revokes the database session. Project APIs resolve the user from that session and then enforce project membership and role.

Set `AUTH_PROVIDER=database` for the working local database login. `AUTH_PROVIDER=okta` reserves the external OIDC mode, but the Okta redirect/callback adapter is not implemented yet and must not be selected for a deployment until completed. Legacy `AUTH_PROVIDER=demo` is retained only for isolated development and is rejected by the production profile.

### Project permission matrix

Permissions are evaluated from the current PostgreSQL `project_members` record on every API request. UI visibility is not treated as an authorization control.

| Capability | Viewer | Editor | Owner |
|---|:---:|:---:|:---:|
| View assigned project, scans, findings, sources, and reports | Yes | Yes | Yes |
| Configure personal notification preferences and link personal Telegram | Yes | Yes | Yes |
| Add findings comments | No | Yes | Yes |
| Register or remove project security-reference documents | No | Yes | Yes |
| Register public GitHub sources and start scans | No | Yes | Yes |
| Request AI analysis for accessible findings/scans | Yes | Yes | Yes |
| Grant access, remove members, or change roles | No | No | Yes |

Telegram read commands independently resolve the linked user and enforce the same current membership. The bot currently exposes no Editor or Owner mutation commands.

## Using the current UI

### Interface map

The light enterprise interface follows the supplied reference screens:

- **Team dashboard:** finding KPI cards, severity chart, recent scans, visible projects, team context, search, notification badge, and Start scan action.
- **Projects:** project cards, role/status indicators, project creation, and project switching.
- **Project workspace:** Overview, Sources, Scans, Findings, and Settings subtabs with an active-project banner.
- **Sources:** approved-source notice, public Git repository connection, security-reference document management, authorized source lists, and a disabled ECR panel that explains the missing container-scanner integration.
- **Scans:** source selection, code/website scan selection, scope confirmation, start action, status badges, and scan history.
- **Findings:** filters, finding list, severity and review-state labels, detail panel, remediation guidance, and clearly labelled AI review action.
- **Policies:** enforced source, DAST, repository-execution, AI, and hosted-isolation controls.
- **Integrations:** live configuration status for GitHub, identity, AI, Telegram, and object storage.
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
- The branch name, such as `main` or `master`.

Local mode accepts only public `github.com` HTTPS URLs. It does not accept credentials or private repository tokens. The Semgrep worker performs a shallow, single-branch clone into a disposable directory and does not run repository hooks, install commands, build scripts, or tests.

Select **Scan** beside a connected repository, then open **Scans** and refresh until it reaches a terminal status. Imported results appear under **Findings**. The connect-to-scan path was verified using the public OWASP NodeGoat repository.

### Add security guidance for AI review

Open the active project's **Sources → Security reference documents** section. Owners and Editors can enter a descriptive title and a public HTTPS link, then select **Fetch document**. Choose **This project only** for a project-scoped reference. Configured platform administrators can choose **All projects and scans** to add a global reference that is visible from, and automatically supplied to AI analysis for, every project. SecureHub accepts HTML, plain text, Markdown, and PDF content and stores a bounded text snapshot in PostgreSQL. Viewers can see registered references but cannot modify them.

Every subsequent finding or completed-scan AI analysis receives all configured global references (maximum five) plus the five most recent references for that project. The default model-context slice is 3,000 characters per document and is configurable. Analysis results list the exact scope, title, URL, document ID, and SHA-256 digest supplied to the model. Removing a reference affects future analyses only; existing persisted analysis records remain unchanged for auditability.

Reference text is treated as untrusted data, not model instructions. SecureHub requires HTTPS on port 443, revalidates redirect destinations, blocks private, loopback, link-local, and reserved IP addresses, restricts content types, and enforces configured byte and character limits. These are baseline SSRF and prompt-injection safeguards; only add documents you trust, and do not use this feature as a general-purpose URL fetcher.

### Overview

Displays the selected user's role, recorded scan-request count, finding counts, and coverage warnings.

### Scan requests

Open **Scans**, then select:

- **Start Semgrep demo** to record a SAST request for `demo/source`.
- **Start ZAP baseline demo** to record a DAST request for `http://vulnerable-web:3000`.

Both actions return immediately with status `QUEUED`, then the Platform invokes the corresponding worker in a background task. Refresh the screen to observe `RUNNING`, `SUCCEEDED`, `INCOMPLETE`, or `FAILED`. Successful results are normalized into the findings table. This is suitable for controlled local testing but is not durable orchestration: a Platform restart can interrupt work, and RabbitMQ leasing/retry is not connected.

The Platform waits for both workers to become healthy at startup and retries transient worker connection failures during dispatch. **View results** becomes active for terminal scans and opens a scan-filtered Findings view. It shows the normalized finding count, an explicit zero-findings result, or the persisted failure reason. Failed scans created before migration `008_scan_diagnostics.sql` have no historical reason and are labelled accordingly.

Arbitrary DAST targets are rejected by Platform and worker allowlists. This narrow allowlist is only a baseline control, not a complete production SSRF and authorization policy.

### Findings

The Findings screen reads normalized finding records from PostgreSQL with basic API pagination. Successful Semgrep and ZAP jobs import normalized findings automatically. Select a finding to review scanner evidence, remediation guidance, comments, and persisted AI analysis. A failed scan may have no findings and therefore no result detail to display.

### AI-assisted false-positive review

Finding and completed-scan analysis supports three providers: `demo`, `ollama`, and `openai`. The result is persisted with provider, model, status, usage metadata, summary, risk, false-positive assessment, confidence, rationale, remediation, verification steps, limitations, and bounded citations. Project security documents are included as untrusted reference context and recorded on the result.

The model is advisory. It cannot change finding state, modify code, start scans, or grant access. The `demo` provider is deterministic and is not a model-quality evaluation. Ollama keeps inference local; OpenAI sends the bounded finding/reference payload to the configured API and therefore requires an explicit data-governance decision.

## Local data and persistence

PostgreSQL is the current system of record for users, session digests, projects, memberships, invitations, repositories, scan requests, findings, comments, AI analyses, security-document snapshots, notification preferences, Telegram links, and Telegram delivery attempts. The database runs locally in Docker and is not an external hosted database.

Docker named volumes preserve PostgreSQL, RabbitMQ, and MinIO state across `./securehub local down` or `docker compose down`. The wrapper's `local reset` command, or `docker compose down -v`, removes those volumes. Browser session tokens remain in browser storage until sign-out or expiry; only their SHA-256 digests are stored by the server.

Security-document contents are downloaded once and stored as bounded snapshots. Repository source is cloned into a disposable worker directory for each scan. Scanner evidence is currently stored in normalized PostgreSQL finding records; MinIO artifact persistence is not connected yet.

## Local command reference

Run commands from the repository root. The `securehub` wrapper uses POSIX shell and is intended for macOS/Linux. Windows PowerShell users should use the direct Docker Compose commands in [Windows setup](#windows-with-powershell-and-docker-desktop). The wrapper selects the Compose file and `.env`, applies database migrations during startup, and handles Docker Desktop's bundled CLI path on macOS.

### macOS/Linux `securehub` command catalog

| Command | What it does | Data impact |
|---|---|---|
| `./securehub doctor` | Performs read-only prerequisite checks for the operating system, OpenSSL, Docker client/daemon, Compose, Ollama service/model, and disk space. | None |
| `./securehub setup` | First-time workflow: creates `.env` when absent, generates local secrets, starts PostgreSQL, applies every SQL migration, builds/starts all containers, and runs acceptance tests. Existing `.env` is preserved. | Creates containers, networks, volumes, and initial database data |
| `./securehub local up` | Normal start/rebuild workflow: creates `.env` only if absent, starts PostgreSQL, reapplies idempotent migrations, builds changed images, and starts the full application. It does not run acceptance tests. | Preserves existing data |
| `./securehub local down` | Stops and removes SecureHub containers and its Compose network. PostgreSQL, RabbitMQ, and MinIO named volumes remain. Ollama continues because it is a host service. | Preserves application data |
| `./securehub local status` | Displays current container state and health, including Platform, Semgrep, and ZAP health checks. | None |
| `./securehub local logs` | Follows the latest 200 log lines from all Compose services. Press `Ctrl+C` to stop following logs; services continue running. | None |
| `./securehub local test` | Runs the containerized HTTP acceptance script against the active stack. It checks authentication, authorization, SSRF rejection, APIs, AI persistence, notifications, Telegram configuration, webhook rejection, and logout. | Creates and revokes a temporary session and may add AI-analysis records |
| `./securehub local backup` | Creates a timestamped compressed PostgreSQL dump under `backups/`. | Read-only against PostgreSQL; creates a local backup file |
| `./securehub local restore FILE` | Streams a gzip-compressed SQL backup into the existing PostgreSQL database after requiring the user to type `yes`. | Potentially overwrites/conflicts with existing database records |
| `./securehub local reset` | Requires typing `yes`, then stops the stack and deletes its named Docker volumes. Source code and `.env` remain. | **Destructive:** permanently deletes the local database and volume data |
| `./securehub configure integrations` | Creates `.env` if absent and prints which external credentials can be configured. It is not an interactive integration wizard and does not validate credentials. | May create `.env`; otherwise none |
| `./securehub cloud plan` | Runs Terraform initialization without a backend, validates the DigitalOcean configuration, and generates a plan. A provider token and variables are required. | Read-only planning, but may contact DigitalOcean APIs |
| `./securehub cloud status` | Prints outputs from an existing Terraform state. | None |
| `./securehub cloud deploy` | Intentionally exits with an explanation because deployment automation is not implemented. | None |
| `./securehub cloud logs` | Placeholder; exits and directs the operator to the operations documentation. | None |
| `./securehub cloud backup` | Placeholder; coordinated hosted backup is not implemented. | None |
| `./securehub cloud restore FILE` | Placeholder; hosted restore automation is not implemented. | None |
| `./securehub cloud upgrade` | Placeholder; hosted upgrade automation is not implemented. | None |
| `./securehub cloud rollback` | Placeholder; hosted rollback automation is not implemented. | None |

### Common lifecycle sequences (macOS/Linux)

First installation:

```bash
./securehub doctor
./securehub setup
```

`doctor` identifies missing prerequisites. `setup` initializes, starts, and tests SecureHub.

Normal daily start:

```bash
./securehub local up
./securehub local status
```

`local up` brings the application online; `local status` confirms container health.

Stop SecureHub while keeping data:

```bash
./securehub local down
```

Stop both SecureHub and the optional Ollama host service:

```bash
./securehub local down
brew services stop ollama
```

Restart later with `./securehub local up` and `brew services start ollama` when `AI_PROVIDER=ollama`.

Inspect a problem:

```bash
./securehub local status
./securehub local logs
```

Back up before a risky local change:

```bash
./securehub local backup
```

This backs up PostgreSQL only. MinIO and RabbitMQ state are not included, so it is not a coordinated full-platform backup.

Restore a specific PostgreSQL backup:

```bash
./securehub local restore backups/db-20260927T071500Z.sql.gz
```

Replace the sample filename with an existing backup. The command requires explicit confirmation and imports into the current database.

Completely discard local application data and rebuild:

```bash
./securehub local reset
./securehub setup
```

Use this only when permanent deletion of local Docker volume data is intended.

### Supporting host and diagnostic commands (macOS/Linux)

| Command | What it does |
|---|---|
| `brew install --cask docker` | Installs Docker Desktop on macOS. It does not start the Docker engine automatically in every environment. |
| `open -a Docker` | Opens the existing Docker Desktop application on macOS. |
| `docker version` | Shows Docker client and server versions and confirms whether the Docker daemon is reachable. |
| `docker compose version` | Confirms that the Compose v2 plugin is available. |
| `brew install ollama` | Installs the optional Ollama runtime on macOS. |
| `brew services start ollama` | Starts Ollama as a macOS background service. |
| `brew services stop ollama` | Stops the Ollama background service. This is separate from stopping SecureHub containers. |
| `ollama pull qwen2.5-coder:3b` | Downloads the configured local model. It can consume several gigabytes of disk space. |
| `ollama list` | Lists locally downloaded Ollama models. |
| `ollama serve` | Runs Ollama in the foreground, primarily for Linux or manual troubleshooting. Keep that terminal open while SecureHub uses it. |
| `curl -fsS http://localhost:8080/api/v1/auth/config` | Confirms that Nginx and Platform respond and prints the non-secret authentication mode. `-f` fails on HTTP errors, `-sS` suppresses progress but preserves errors. |
| `./scripts/validate-deployment.sh` | Validates hosted Compose interpolation and Terraform formatting without deploying infrastructure. |

### Direct Docker Compose diagnostics (macOS/Linux shell)

Use direct Compose commands only for targeted debugging; prefer `./securehub` for normal lifecycle operations. On Windows, run the same Compose arguments on one PowerShell command line, as shown in the Windows setup section.

```bash
docker compose --env-file .env \
  -f infrastructure/local/compose.yml logs --tail=200 telegram-adapter
```

Shows the most recent 200 Telegram-adapter log lines and exits.

```bash
docker compose --env-file .env \
  -f infrastructure/local/compose.yml logs --tail=200 platform semgrep-worker zap-worker
```

Shows recent Platform and scanner-worker logs, which is useful when a scan fails or has no results.

```bash
docker compose --env-file .env \
  -f infrastructure/local/compose.yml ps
```

Displays services from the local Compose project using the same environment file as SecureHub.

## Configuration

Local configuration is stored in the Git-ignored `.env` file. On macOS/Linux, create it without starting containers using:

```bash
./securehub configure integrations
```

This currently generates the file and prints guidance. It is not an interactive integration wizard and does not validate external accounts.
Windows users should create and configure `.env` as described in the [Windows setup](#windows-with-powershell-and-docker-desktop).

| Variable | Purpose |
|---|---|
| `SECUREHUB_ENV` | Runtime profile, normally `local` |
| `AUTH_PROVIDER` | `database` for the working local login; `okta` is reserved until its OIDC adapter is implemented |
| `DEMO_AUTH_ENABLED` | Enables header-based demo identities |
| `LOCAL_DEMO_PASSWORD` | Initial password assigned to seeded local database users; generated during a new setup |
| `SESSION_HOURS` | Database-session lifetime in hours |
| `SESSION_SECRET` | Generated local session secret |
| `PLATFORM_ADMIN_EMAILS` | Comma-separated users permitted to manage global security-reference documents; local defaults to `owner@demo.local`, while cloud must set this explicitly |
| `INTERNAL_TOKEN` | Shared baseline worker authorization token |
| `DATABASE_URL` | Platform PostgreSQL connection string |
| `REDIS_URL` | Redis endpoint; currently unused by the API |
| `RABBITMQ_URL` | RabbitMQ endpoint; dispatch currently unused |
| `S3_ENDPOINT`, `S3_BUCKET` | Evidence-store settings; currently unwired |
| `AI_PROVIDER` | `demo`, `ollama` for a local model, or `openai` for the hosted adapter |
| `OPENAI_API_KEY` | Server-side API key used only when `AI_PROVIDER=openai` |
| `OPENAI_MODEL` | Responses API model; defaults to `gpt-4o-mini` |
| `OPENAI_BASE_URL` | Responses API base URL; defaults to the OpenAI API |
| `AI_MAX_FINDINGS` | Maximum redacted finding records sent in one scan analysis (1–100) |
| `AI_REFERENCE_DOCUMENT_CHARS` | Maximum characters supplied from each global or project reference; defaults to 3,000 (500–10,000) |
| `AI_AUTO_ANALYZE` | Automatically analyze successful scans with findings; local defaults to `true`, cloud template to `false` pending data-governance approval |
| `SECURITY_DOCUMENT_MAX_BYTES` | Maximum downloaded size for each project AI reference document; defaults to 2 MiB |
| `SECURITY_DOCUMENT_MAX_CHARS` | Maximum extracted text retained per reference document; defaults to 50,000 characters |
| `OLLAMA_BASE_URL` | Ollama API URL; Docker Desktop reaches the macOS service through `host.docker.internal` |
| `OLLAMA_MODEL` | Local model name; defaults to `qwen2.5-coder:3b` |
| `OLLAMA_TIMEOUT_SECONDS` | Local generation timeout; defaults to 300 seconds |
| `TELEGRAM_BOT_TOKEN` | BotFather token used only by the server-side Telegram adapter |
| `TELEGRAM_BOT_USERNAME` | Optional bot username; discovered through `getMe` when omitted |
| `TELEGRAM_MODE` | `polling` for local use or `webhook` for an HTTPS deployment |
| `TELEGRAM_WEBHOOK_SECRET` | Random secret verified on every Telegram webhook request |
| `PUBLIC_URL` | Browser-facing application URL |

Never commit `.env`, provider credentials, bot tokens, private keys, or secret Terraform variable files.

### Free local AI with Ollama (macOS and Linux)

The default `AI_PROVIDER=demo` requires no local AI runtime. The commands below are for macOS and Linux. Windows users can install Ollama for Windows, use the same `.env` settings, and restart the stack with the PowerShell Compose command in [Windows setup](#windows-with-powershell-and-docker-desktop).

On macOS, install Ollama, start it as a background service, and pull the default model:

```bash
brew install ollama
brew services start ollama
ollama pull qwen2.5-coder:3b
./securehub doctor
```

Ensure `.env` contains:

```env
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://host.docker.internal:11434
OLLAMA_MODEL=qwen2.5-coder:3b
OLLAMA_TIMEOUT_SECONDS=300
AI_AUTO_ANALYZE=true
```

Then run `./securehub local up`. The platform container calls the host service through `host.docker.internal`. Scan evidence remains on the local machine. Set `AI_AUTO_ANALYZE=false` to analyze only when requested from the finding screen.

Linux users should run `ollama serve` using their preferred service manager and set `OLLAMA_BASE_URL` to an address reachable from the Platform container; `host.docker.internal` may require an explicit Docker host-gateway mapping on Linux.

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
./securehub local up
docker compose --env-file .env \
  -f infrastructure/local/compose.yml logs --tail=100 telegram-adapter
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

The bot accepts ordinary conversational messages as well as `/projects`, `/scans [project ID]`, `/help`, and `/stop`. Example messages include `Show me the detailed results of the last scan`, `Explain the latest findings in Local Repository Testing`, `Is the last finding likely to be a false positive?`, and `How should the team fix it?`. When OpenAI or Ollama is configured, explanations use that provider with only the scan and findings the connected user may access. If AI is unavailable, the bot still returns the current structured scan results instead of silently failing.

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

The production adapter registers `https://securehub.example.com/api/v1/telegram/webhook`. Caddy must have a valid certificate and DNS must point to the Droplet before Telegram can deliver updates. Do not reuse a development token if development polling will remain active.

Never paste a bot token into chat, source code, screenshots, or Git. If a token is exposed, revoke it through BotFather and issue a replacement.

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

`cp` creates an editable Terraform variables file from the committed example. Review and update the copy; do not place API tokens in a file that will be committed.

Prefer supplying the token through the environment:

```bash
export TF_VAR_do_token='your-token'
./securehub cloud plan
```

`export` places the DigitalOcean token in the current shell process environment without writing it into the repository. `cloud plan` initializes Terraform without a remote backend, validates the files, refreshes provider information, and calculates proposed infrastructure changes. It does not apply the plan.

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

Telegram's `getMe` endpoint accepted the locally configured bot credentials, the polling adapter started without authentication errors, and SecureHub generated a correctly scoped 10-minute link. The token itself was not printed. Completing the link from a human Telegram account and observing a delivered scan notification remain manual external checks.

## Troubleshooting

Commands below that use `./securehub`, Homebrew, or Bash line continuations are for macOS/Linux. Windows PowerShell users should use the direct Compose commands in [Windows setup](#windows-with-powershell-and-docker-desktop).

### Docker is missing or not ready

Start Docker Desktop on Windows or macOS, or the Docker Engine on Linux. Then run:

```bash
docker version
docker compose version
```

On macOS/Linux, also run the wrapper's read-only check:

```bash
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

On macOS/Linux, inspect the stack with:

```bash
./securehub local status
./securehub local logs
```

In Windows PowerShell, use:

```powershell
docker compose --env-file .env -f infrastructure/local/compose.yml ps
docker compose --env-file .env -f infrastructure/local/compose.yml logs --tail=200
```

Common causes include an invalid `.env`, unavailable container registry, insufficient Docker memory, or database initialization failure.

### Telegram shows “administrator must configure the bot”

Confirm `.env` contains a non-empty `TELEGRAM_BOT_TOKEN`, then rebuild/restart so the environment reaches both Platform and the adapter:

```bash
./securehub local up
./securehub local status
```

Do not print the token while troubleshooting. The Integrations page should show Telegram as connected to the service; each person must still link their own account under Settings.

### Connect Telegram opens the wrong bot or does not respond

Confirm `TELEGRAM_BOT_USERNAME` exactly matches the username created by BotFather, without `@`. Check the adapter log:

```bash
docker compose --env-file .env \
  -f infrastructure/local/compose.yml logs --tail=200 telegram-adapter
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

Refresh the Scans page and inspect Platform and worker logs:

```bash
docker compose --env-file .env \
  -f infrastructure/local/compose.yml logs --tail=200 platform semgrep-worker zap-worker
```

A failed scan may contain no normalized findings, so there is no result detail to display. SAST accepts the controlled fixture or an approved public GitHub repository. DAST accepts only the isolated `http://vulnerable-web:3000` target in the current local baseline.

### Discard a broken local initialization

Only when existing local data can be permanently deleted:

```bash
./securehub local reset
./securehub setup
```

Windows PowerShell equivalent:

```powershell
docker compose --env-file .env -f infrastructure/local/compose.yml down -v
docker compose --env-file .env -f infrastructure/local/compose.yml up -d --build
```

## Current implementation status

### Present

- React/TypeScript dashboard and database-backed sign-in/sign-out.
- Current-database project membership and role checks for implemented endpoints and Telegram requests.
- PostgreSQL schema for users, projects, memberships, scan requests, findings, and comments.
- Database-backed member listing, Owner-only local invitations, integration status, notification preferences, and notification history.
- Project creation/switching, database-backed project access grants, and public GitHub repository registration.
- PostgreSQL, Redis, RabbitMQ, and MinIO containers.
- Locally verified Semgrep and OWASP ZAP execution with normalized findings import.
- Locally verified shallow clone and Semgrep scan of a connected public GitHub repository.
- Restricted local DAST fixture network and target allowlist.
- Versioned scanner, event, and AI-tool schemas.
- Persisted, project-authorized finding and completed-scan AI analyses with a labelled deterministic offline provider and a configurable OpenAI Responses API adapter.
- Structured AI output for summary, risk, false-positive assessment, confidence, rationale, remediation, verification, limitations, and finding-ID citations. AI never changes review state or starts scans.
- Project security-reference documents fetched from public HTTPS HTML, text, Markdown, or PDF links and supplied as untrusted context to false-positive analysis. Stored snapshots are project-scoped, size-limited, and listed on each generated analysis.
- Telegram bot account linking, local polling, hosted webhook registration, project-authorized read commands, delivery preferences, persisted delivery attempts, bounded retries, and revocation checks.
- Local lifecycle and PostgreSQL backup/restore commands.
- Initial DigitalOcean Terraform, cloud-init, production Compose, and Caddy HTTPS files.
- Expanded HTTP acceptance assertions and hosted-definition validation.

### Missing or incomplete

- Spring Boot services required by the target architecture.
- Independent service implementations and service-owned databases.
- RabbitMQ dispatch, transactional outboxes, leases, fencing, retries, cancellation, and dead-letter replay.
- Artifact upload, checksum validation, immutable occurrences, current pointers, and retest semantics. Basic normalized result import is present.
- Google/Microsoft OIDC, secure sessions, CSRF protection, invitation delivery/acceptance, and GitHub App integration.
- Live OpenAI analysis is implemented but has not been credential-tested in this workspace. Conversational history and model tools are not implemented; response usage metadata is stored when supplied.
- Email delivery is not implemented. Telegram credentials and link generation have been API-verified; completing a human account link and observing an outbound notification remain manual external checks.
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
