# Backend services

The browser reaches the platform API through the frontend Nginx proxy. The platform app composes Authentication, Projects, Scans, Findings, AI Analysis, Notifications, and Telegram domain routes into one API process.

Domain modules reuse audited authentication, database, validation, and provider primitives from the `shared/securehub` package. Queue consumers, recovery and event roles remain independent processes; Semgrep and ZAP remain isolated untrusted-workload services.

Files:

- `main.py` — platform API composition and session identity middleware
- `services/authentication` — authentication and sessions
- `services/projects` — projects, membership, repositories, and references
- `services/scans` — scan registry, profiles, transactional job creation, worker claim/result APIs, lease recovery, and outbox/event roles
- `services/findings` — findings, review workflow, metrics, audit views, and idempotent RabbitMQ ingestion
- `services/ai-analysis` — provider settings, guardrails, analysis, and chat
- `services/notifications` — preferences and in-app notifications
- `services/telegram` — linking, webhook/polling, authorization, and delivery
- `shared` — common hardened primitives used by domain services
- `database/migrations` — ordered PostgreSQL migrations

The `shared/securehub/` package contains stable internal boundaries for
configuration, database access, RabbitMQ topology, security policy, validation, HTTP models,
redaction, scanner contracts, application construction, and route ownership.
`backend/main.py` composes the domain route modules into the platform API.
Domain logic and worker code remain in their respective packages. External
routes, database tables, and environment names remain unchanged.

The current stage uses one PostgreSQL cluster and shared schema. Scan creation and findings ingestion use transactional outbox/inbox records; the shared schema remains a transitional ownership limitation. Raw scanner reports are retained as JSONB evidence in PostgreSQL and are not exposed by public APIs. MinIO/S3 use is deferred.
