# Services, security, observability, and testing

## Service and contract design

- Align services with business capabilities and data ownership. A Dockerfile does not by itself create a sound microservice boundary.
- Expose small versioned contracts. Evolve schemas compatibly, reject unknown unsafe operations, and add contract tests for producers and consumers.
- Use correlation IDs across gateway, domain service, worker, and notification paths. Emit structured logs and bounded metrics without secrets or raw sensitive evidence.
- Make queued work idempotent with stable request identity, explicit status transitions, deadlines, retries with backoff, and a terminal failure reason.
- Define health/readiness separately: liveness proves the process runs; readiness proves required dependencies are usable.
- Prefer asynchronous events only when loose coupling, buffering, or independent consumers justify the operational cost.

## Security baseline

- Use allowlists, canonicalization, DNS/IP revalidation, redirect validation, timeouts, response-size limits, and egress controls for server-side URL retrieval and DAST.
- Enforce authentication, project membership, role, and resource ownership server-side on every operation. UI controls are convenience, not authorization.
- Apply least privilege to containers, database roles, filesystem mounts, network access, tokens, and third-party integrations.
- Hash passwords with an approved adaptive construction, hash session tokens at rest, rotate/revoke credentials, and use secure cookie/session controls in hosted environments.
- Redact credentials, personal data, private code, and tokens before logs or hosted AI calls. Keep audit events tamper-evident and retention-bounded.
- Pin dependencies and container bases deliberately; scan and update them through reviewed CI rather than automatically accepting breaking upgrades.

## Verification strategy

- **Unit tests:** pure policy, validation, schedules, state transitions, redaction, mapping, and error translation.
- **Contract tests:** scanner jobs/results, AI schemas, gateway ownership, and event compatibility.
- **Integration tests:** database transactions, service authorization, adapters, migrations, and failure paths.
- **Acceptance tests:** critical user journeys through the deployed local topology, including unauthorized and negative cases.
- **Frontend tests:** components and interactions for filtering, navigation, forms, accessibility, responsive states, and error recovery.

Use Arrange–Act–Assert where it improves clarity. Name tests by observable behavior. Every defect fix gets a regression test when practical. Tests must be deterministic, isolated, safe to rerun, and must not require billable services or attack arbitrary external targets.

Run the checks relevant to the change, normally mirroring `.github/workflows`: Python compile/unit tests, frontend dependency install/build, schema/config validation, and local acceptance for cross-service behavior. Do not claim full verification when only a subset ran.
