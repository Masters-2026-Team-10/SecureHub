# Proposal

## Why

SecureHub deploys multiple control-plane API containers, each exposing overlapping domain routes. Consolidating them into one platform API image reduces operational surface while retaining independently managed workers — scanner workers, outbox relay, lease recovery, scan-event consumer, and findings consumer — as separate processes.

## What Changes

- Create `backend/main.py` as the single FastAPI application entrypoint composing all domain route registrars.
- Expose health, readiness, and contract-status endpoints on the unified app.
- Keep scanner workers, outbox relay, recovery, scan-event consumer, and findings consumer as separate backend worker processes reusing the platform image.
- Preserve all existing public API paths, request/response schemas, authorization checks, and environment variable names.
- SAST and DAST workers remain separate scanner images under `services/scanners/`.

## Capabilities

### New Capabilities

- `platform-api`: The unified control-plane API that composes all domain routes (authentication, projects, scans, findings, AI, notifications, Telegram) into one FastAPI application and one deployable image, with worker roles run as separate processes.

### Modified Capabilities

- None. This change alters deployment topology, not API behavior. Endpoint contract, roles, idempotency, and rate-limit behavior stay unchanged.

## Impact

- `backend/main.py` — new unified app entrypoint
- `infrastructure/compose.yml` and overlays — platform API and worker services share one image
- CI workflows — compile/test targets for the unified backend image
- `README.md` — deployment and architecture docs reference the platform API
