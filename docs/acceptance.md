# Acceptance matrix — 2026-09-27

Status reflects evidence, not intent. Docker Desktop 4.92.0 was started on Apple Silicon; Compose build/startup, browser/API endpoints, expanded HTTP acceptance, a real Semgrep scan, and a real ZAP baseline scan were executed successfully.

| Scenario | Status | Evidence / gap |
|---|---|---|
| Clean-machine bootstrap | Qualified | Doctor detects missing Docker; setup requires official Docker installation and does not silently elevate |
| One-command startup | Locally verified | `./securehub setup` built and started the environment; Platform and PostgreSQL reported healthy |
| Project/member roles | Partially verified | Seeded project read and Viewer mutation denial passed baseline HTTP acceptance |
| Project creation and access grant | Locally verified | Created `Local Repository Testing`; Editor grant was immediately visible to the seeded Editor identity |
| Public repository connection/scan | Locally verified | Registered OWASP NodeGoat and scan `58e0f7f8-e340-4e18-9135-77da0bf37fad` reached `SUCCEEDED` |
| Semgrep controlled fixture | Locally verified | API job `e266f9c1-f12f-44ef-8c56-0c5535de22f6` succeeded and imported rule `securehub.javascript.command-injection` |
| ZAP approved fixture | Locally verified | API job `026d5d79-e9a4-46b9-bd97-442707ade3f0` completed against the isolated allowlisted target |
| DAST SSRF rejection | Partially verified | Platform rejection of an unauthorized loopback target passed; execution-time DNS/redirect controls are absent |
| AI conversations | Simulated | Deterministic labelled response; no persisted conversations or live model |
| Viewer mutation denial | Locally verified | Acceptance assertion passed against the running Platform container |
| Production rejects demo auth | Locally verified | Production container exited with `RuntimeError: Production profile rejects demo authentication` |
| Scanner contract | Implemented, statically verified | JSON Schemas v1 parse successfully; worker contract tests are absent |
| Backup/restore | Partial, unverified | PostgreSQL only; evidence store omitted |
| Cloud IaC validation | Partial | Hosted Compose interpolation and Terraform formatting passed; provider init/plan and deployment require credentials |
| Invitations, GitHub, OIDC | Not implemented | — |
| Async dispatch/outbox/leases | Partial | In-process background dispatch works locally; RabbitMQ/outbox/leases/retry are absent |
| Import/history/retest | Partial | Normalized findings import works; occurrences/current pointers/retest semantics are absent |
| Telegram | Not implemented | — |
| Cache outage correctness | Not implemented | — |
| Deployment smoke test | Blocked | credentials and deploy automation absent |

The application must not be described as complete until the missing requirements have implementation and verification evidence.
