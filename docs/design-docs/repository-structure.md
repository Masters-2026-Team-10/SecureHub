# Repository structure

SecureHub uses a **modular control-plane API plus isolated background and scanner workers**. Domain modules remain separately owned in source; the control plane is deployed as one API image. Independently managed worker processes use the same API image where they need its code.

```text
SecureHub/
├── frontend/
│   └── web/                    React UI + Nginx container
├── backend/
│   ├── main.py                 Unified platform API entrypoint
│   ├── app/                    Application composition and middleware
│   ├── domains/                Domain modules
│   ├── workers/                Background worker roles
│   ├── shared/                 Shared security and persistence primitives
│   └── alembic/                Alembic migration environment and versioned revision chain
├── services/
│   └── scanners/
│       ├── semgrep/            SAST worker and rules
│       └── zap/                DAST worker
├── contracts/                  Versioned scanner/event/AI JSON contracts
├── infrastructure/
│   ├── local/                  Local Docker Compose topology
│   └── digitalocean/           Production-oriented deployment definitions
├── fixtures/                   Test-only source and website targets
├── tests/
│   ├── unit/                   Fast isolated tests
│   └── acceptance/             Running-stack HTTP tests
├── docs/                       Architecture, operations, and acceptance docs
├── .github/workflows/          CI/CD definitions
└── scripts/local_setup/        Supported operator CLI (POSIX + PowerShell)
```

## Ownership boundaries

| Directory | Responsibility | Deployable? |
|---|---|---|
| `frontend/web` | Browser UI and reverse proxy | Yes; own Dockerfile |
| `backend/main.py` | Composes domain routes into the platform API; maps browser session credentials to the established internal identity header | Yes; `backend/Dockerfile` |
| `backend/app/*` | Application composition and middleware | Library modules in the platform image |
| `backend/domains/*` | Authentication, projects, scans, findings, AI, notifications and Telegram domain modules | Library modules in the platform image |
| `backend/workers/*` | Background worker roles (findings ingestion, scans recovery/relay/events) run as separate processes from the platform API | Worker processes in the platform image/runtime |
| `backend/shared` | Reused authentication, validation, database and provider primitives | Library only |
| `services/scanners/semgrep` | Semgrep queue consumer, process cancellation, and normalized/raw results | Yes; own Dockerfile |
| `services/scanners/zap` | ZAP queue consumer, target revalidation, and normalized/raw results | Yes; own Dockerfile |
| `fixtures/vulnerable-web` | Controlled acceptance-test target | Test only; own Dockerfile |

Do not add a Compose service merely to reserve a future name. A new independently deployed process needs an owned source directory, dependency manifest, health endpoint, tests, contract, and a real caller. Shared security primitives belong under `backend/shared`; business routes belong to one domain module.

New scanners are the intended microservice extension point. Follow the scanner registry instructions in the main README and place each new implementation under `services/scanners/<scanner-name>/`.
