# Backend

The unified control plane composes domain routes in `backend/app` and exposes a single API in `backend/main.py`. Domain modules live under `backend/domains`, shared primitives under `backend/shared`, and background workers under `backend/workers` (scanner executables under `services/scanners`).

Domain modules reuse audited authentication, database, validation, and provider primitives from the `shared/securehub` package. Queue consumers, recovery and event roles remain independent processes; Semgrep and ZAP remain isolated untrusted-workload services.

## Domain ownership
- `domains/authentication` — authentication and sessions
- `domains/projects` — projects, membership, repositories, and references
- `domains/scans` — scan registry, profiles, transactional job creation, worker claim/result APIs, and scan orchestration
- `domains/findings` — findings, review workflow, metrics, audit views, and idempotent ingestion
- `domains/ai-analysis` — provider settings, guardrails, analysis, and chat
- `domains/notifications` — preferences and in-app notifications
- `domains/telegram` — linking, webhook/polling, authorization, and delivery
- `workers/` — independent worker processes (findings ingestion, scans recovery/relay/events)
- `shared/` — common hardened primitives used by domains
