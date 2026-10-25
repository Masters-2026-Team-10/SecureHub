# Backend services

The browser reaches only `api-gateway`. It routes requests to independently deployed Authentication, Projects, Scans, Findings, AI Analysis, Notifications, and Telegram services.

Domain services reuse audited authentication, database, validation, and provider primitives from the `shared/securehub` package, while each process exposes only its assigned routes. Semgrep and ZAP remain isolated untrusted-workload services.

Files:

- `services/api-gateway` — browser-facing reverse proxy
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
redaction, scanner contracts, application construction, and gateway/service
route ownership. Service entrypoints use
`securehub.app_factory.create_service_app`; domain routes and workers are owned
by their respective service packages. External routes, database tables,
environment names, and service entrypoints remain unchanged.

The current stage uses one PostgreSQL cluster and shared schema. Scan creation and findings ingestion use transactional outbox/inbox records; the shared schema remains a transitional ownership limitation. Raw scanner reports are retained as JSONB evidence in PostgreSQL and are not exposed by public APIs. MinIO/S3 use is deferred.
