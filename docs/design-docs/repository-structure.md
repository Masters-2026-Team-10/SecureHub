# Repository structure

SecureHub currently uses a **modular control plane plus isolated scanner workers**. Only independently deployable processes have Dockerfiles.

```text
SecureHub/
├── frontend/
│   └── web/                    React UI + Nginx container
├── backend/
│   ├── services/               Gateway, domain APIs, and scanner-role entrypoints
│   ├── shared/                 Shared security and persistence primitives
│   └── database/migrations/    Ordered PostgreSQL schema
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
| `backend/services/api-gateway` | Browser-facing routing and upstream health | Yes; own Dockerfile |
| `backend/services/*` | Authentication, projects, scans, findings, AI, notifications and Telegram APIs; Scans and Findings also own queue consumer roles | Yes; each owns a Dockerfile |
| `backend/shared` | Reused authentication, validation, database and provider primitives | Library only |
| `services/scanners/semgrep` | Semgrep queue consumer, process cancellation, and normalized/raw results | Yes; own Dockerfile |
| `services/scanners/zap` | ZAP queue consumer, target revalidation, and normalized/raw results | Yes; own Dockerfile |
| `fixtures/vulnerable-web` | Controlled acceptance-test target | Test only; own Dockerfile |

Do not add a Compose service merely to reserve a future name. A new service must have an owned source directory, dependency manifest, Dockerfile, health endpoint, tests, contract, and a real caller. Shared security primitives belong under `backend/shared`; business routes belong to one domain service.

New scanners are the intended microservice extension point. Follow the scanner registry instructions in the main README and place each new implementation under `services/scanners/<scanner-name>/`.
