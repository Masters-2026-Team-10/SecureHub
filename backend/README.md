# Backend services

The browser reaches only `api-gateway`. It routes requests to independently deployed Authentication, Projects, Scans, Findings, AI Analysis, Notifications, and Telegram services.

Domain services currently reuse audited authentication, database, validation, and provider primitives from `shared/securehub_app.py`, but each process exposes only its assigned routes. Semgrep and ZAP remain isolated untrusted-workload services.

Files:

- `services/api-gateway` — browser-facing reverse proxy
- `services/authentication` — authentication and sessions
- `services/projects` — projects, membership, repositories, and references
- `services/scans` — scan registry, profiles, scheduling, and dispatch
- `services/findings` — findings, review workflow, metrics, and audit views
- `services/ai-analysis` — provider settings, guardrails, analysis, and chat
- `services/notifications` — preferences and in-app notifications
- `services/telegram` — linking, webhook/polling, authorization, and delivery
- `shared` — common hardened primitives used by domain services
- `database/migrations` — ordered PostgreSQL migrations

The shared application is being extracted incrementally. `shared/securehub/`
contains the stable internal boundaries for configuration, database access,
security policy, validation, HTTP models, redaction, scanner contracts,
application construction, and gateway/service route ownership. The service
entrypoints now use `securehub.app_factory.create_service_app`; the small
`shared/securehub_app.py` module remains as a compatibility import while the
remaining handlers are migrated from `shared/securehub/legacy_app.py` in
vertical slices. External routes, database tables, environment names, and
service entrypoints remain unchanged during this transition.

The current stage uses one PostgreSQL cluster and shared schema. The next isolation step is schema-per-service ownership plus transactional outbox events; it should be done with backwards-compatible data migrations rather than duplicating tables.
