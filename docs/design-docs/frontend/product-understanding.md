# SecureHub product and frontend understanding

Rechecked  against **`origin/master` `7dcaffc`** (merge of PR #11 `architecture-2`, ). `git fetch origin master` and `git ls-remote origin refs/heads/master` both returned that SHA, so the remote-tracking reference is current. Branch `Frontend_Enhancement_1` is rebased onto it (0 ahead, 0 behind). Local `master` (`49085fe`) is still 47 commits behind and was not used.

PR #11 changed only `docs/`. `git diff 20cfb06 origin/master -- frontend/web backend contracts` is empty, so the product/API baseline is `7dcaffc` and its frontend/backend trees match `20cfb06`. Routes in `backend/services/*/routes.py` were re-listed this pass; no cancel, scan-by-id, or scan-specific findings endpoints exist.

"Implemented" means code exists at `7dcaffc` and was exercised locally. "Proposal" means the project proposal states it as an objective. "Target" means the architecture package describes it but the code does not implement it. "Future" means neither code nor a committed plan delivers it.

## Sources read

- Guidance: `AGENTS.md`, `frontend/web/AGENTS.md`, `.apm/skills/securehub-engineering-standards/SKILL.md` and `references/typescript-react.md`, Graphify queries over `graphify-out/graph.json`.
- Architecture package (entrypoint replaces the former `docs/architecture.md` and `docs/acceptance.md`): `docs/design-docs/architecture-diagrams/README.md`, `05-logical-architecture.md`, `06-scan-creation.md`, `07-worker-claim.md`, `08-entity-relationship-diagram.md`, `openspec/specs/api/spec.md` (was `docs/design-docs/api-specification.md`), `openspec/specs/observability/spec.md` (was `docs/observability.md`), `openspec/changes/architecture-gap-work-items/` (was `docs/exec-plans/architecture-gap-work-items.md`), `docs/design-docs/repository-structure.md`.
- Product docs: `README.md` ("How SecureHub works", "Using the current UI", "Current implementation status").
- Code: `frontend/web/src/**`; `backend/services/*/routes.py` and `*_service.py`; `backend/shared/securehub/{security,contracts}.py`; `frontend/web/{nginx.conf,vite.config.ts}`.
- Proposal: `MTech SE Project Proposal_Application Security Testing Platform.docx` (Google Drive) and `…Proposal.pdf` (OneDrive, 7 pages). Both were read; the content is the same. The Cellini/Team 10 proposal and empty templates were excluded.
- Previous brief `SecureHub_Frontend_Redesign_Prompt.txt` (the brief that produced the rejected "premium" redesign) and `SecureHub_UI_References_/` (47 screenshots; a sample was re-opened in this pass). The older `SecureHub_UI_References_.zip` contains the same first 35 screenshots.
- **Not accessible:** the 44 Facebook reel links. The first link resolves (HTTP 200, redirect to a reel page), but playback needs the Facebook player and a signed-in session. Video content is not described anywhere in these documents.

## Users and roles

| Role | What they do in SecureHub | Enforcement |
|---|---|---|
| Owner | Everything an Editor does, plus invites people, changes roles and removes members | `membership(..., owner=True)` in `backend/shared/securehub/security.py` |
| Editor | Registers sources, configures, runs and cancels scans, confirms DAST authorization, triages, assigns, comments, requests new AI analysis | `membership(..., write=True)` rejects Viewers |
| Viewer | Reads dashboards, scans, findings, evidence and existing AI advice; exports; asks project chat (answers only); sees people and roles; sets own notification preferences | Any membership |
| Platform admin | Reads platform service health | Allowlist in `is_platform_admin`, never client input |

Personas used in design work: **security analyst** (triage, evidence), **developer** (fix guidance, verification scan), **project lead** (coverage, posture, reporting). Every route under `/projects/:projectId` is project-scoped, so project context must stay visible.

## Information architecture (current code)

Routes are defined once in `src/routes.ts`; groups in `src/layout/Sidebar.tsx`.

| Group | Destination | Path |
|---|---|---|
| — | Dashboard | `/` |
| Projects & sources | Projects | `/projects` |
| | Project overview / Sources / Scans / Findings / Settings tabs | `/projects/:id/{overview,sources,scans,findings,settings}` (`?scan=` on Findings) |
| Operations | Scans, Findings (workspace views) | `/projects/:id/views/{scans,findings}` (`?scanDetail=`, `?finding=`) |
| Governance | Policies, Integrations, Reports | `/policies`, `/projects/:id/views/{integrations,reports}` |
| Intelligence | Insights, AI Assistant, AI Guardrails | `/projects/:id/views/{insights,ai-assistant,ai-guardrails}` |
| Administration | Settings | `/projects/:id/views/settings` |

The same Scans and Findings content is reachable from two places (project tab and workspace view). The scanner list is data-driven (`GET …/scan-types` with a `configured` flag).

## Core journeys and implementation status

| Journey | Implemented | Limits the UI must respect |
|---|---|---|
| Sign in / sign out | Yes — local database users or the selected AWS Cognito user pool (email/password, MFA challenges, password reset, self sign-up for Cognito); both modes use a SecureHub `HttpOnly` `SameSite=Lax` cookie, `/v1/auth/me`, and logout revokes the server session. | No OIDC/SSO redirects or CSRF token; database signup/password-reset endpoints do not exist |
| Project and team | Yes — create project; list members; Owner invites (may return a one-time password for database mode). Cognito identities link to existing users by verified email; pending Cognito invitations are accepted at first sign-in. | Invitation email delivery is not implemented. A Cognito signup without an invitation has no project membership and never becomes Owner automatically. Role change and removal exist in the API (`PUT`/`DELETE …/members/{user_id}`) but **no UI calls them**. Registered-user picker — not implemented. Read-only check of `routes.py`, `project_service.py`, `models.py`, and `security.py` on 11 October 2026: `POST /v1/projects` accepts `{name}` only; members/invitations are per-project; inviting an unknown email in database auth can create an account; there is no user directory. The dialog says “Member selection is not available in this version.” No `/users` call, no scraped memberships, no silent invitations. |
| Source registration | Yes — public GitHub HTTPS repositories can be registered from the Scans form or Sources; authorized website URLs via DAST profiles | No GitHub App, private repos, uploads, or GitHub account/org discovery. Registration does not contact GitHub |
| Scan configuration and launch | Yes — one Scan type dropdown; one source+schedule form; Semgrep (repository) and ZAP (URL); profiles; MANUAL/DAILY/WEEKLY/MONTHLY UTC schedules; Edit frequency popup; pause/resume; run now | In-process dispatch (`scan_runtime.submit`). No cancel, no idempotency key. UI now guards the in-flight save/run for that operation only |
| Job monitoring | Yes — `GET …/scans` (latest 100) on project Overview (and the workspace Scans view), polled 1.5 s while active, 5 s otherwise, stops in hidden tabs | Stored statuses: `QUEUED`, `RUNNING`, `SUCCEEDED`, `INCOMPLETE`, `FAILED`. No percent progress, no claim/lease state |
| Findings triage | Yes — client filter/sort, review state `NEEDS_REVIEW`/`TO_FIX`/`ACCEPTED`, assignment | Server returns at most `limit` (default 50, max 100); UI sends no `limit`. No `FALSE_POSITIVE`. Comments are POST-only and not in the UI |
| Evidence review | Yes — evidence, location, rule, CWE/OWASP identifiers rendered as text | ZAP evidence contains HTML fragments shown as text |
| AI-assisted investigation | Yes — stored per-finding and per-scan analyses (summary, risk, false-positive assessment, **AI confidence**, remediation, verification, limitations, citations); project chat with persisted conversations | Advisory only; analysis POST is Editor/Owner; no streaming, no tool use, no autonomous agent |
| Remediation and verification | Partial — guidance from AI; Reports links to Scans | No automatic retest linkage between a finding and a later scan |
| History and reporting | Yes — scan history, Insights counts, recurring rules, source risk, governance log, JSON snapshot export | No time-series endpoint, CSV, PDF or scheduled delivery |
| Notifications | Yes — in-app inbox, preferences, Telegram link/unlink | No email, Slack or Teams |

## Target architecture vs implemented backend

The architecture package describes the **target**. `docs/exec-plans/architecture-gap-work-items.md` and README "Current implementation status" both state that the code is transitional. Validated against routes and SQL at `7dcaffc`:

| Target capability (source) | Backend at `7dcaffc` | Design consequence |
|---|---|---|
| `POST /projects/{id}/scans` → `202` (06, API spec) | `POST /api/v1/projects/{project}/scans` → 202 `{requestId, jobIds, status:"QUEUED"}`; UI uses `POST …/scan-profiles/{id}/run` → `{requestId, status}` (`scans/routes.py` L77–115) | Keep profile run. Show "Queued", not "Accepted by worker" |
| `GET /scans/{scan_id}` (API spec) | **Not implemented.** Only project list `GET …/scans` (`limit 100`, L117–121) | Scan detail is derived from the loaded list; a scan older than the latest 100 cannot be opened |
| `GET /scans/{scan_id}/findings` (API spec) | **Not implemented.** Findings are project-scoped with `severity`, `limit`, `offset` only (`findings/routes.py` L16–18) | `?scan=` filters already-loaded findings client-side and must say when the list is capped |
| `GET /findings/{finding_id}` (API spec) | **Not implemented** | `?finding=` resolves from the loaded list; show "not in the loaded results" rather than a blank |
| `POST /scans/{id}/cancel`, `CANCELLATION_REQUESTED`, `CANCELLED` (API spec §4) | **Not implemented.** No route. Worker contract `Outcome` includes `CANCELLED` (`contracts.py` L8) but `scans_service.py` L381–382 stores anything except `SUCCEEDED`/`INCOMPLETE` as `FAILED` | No Cancel control. Never show "Cancelled" |
| Lifecycle `QUEUED → CLAIMED → RUNNING → COMPLETED \| FAILED \| CANCELLED \| TIMED_OUT` (05, 07) | `QUEUED → RUNNING → SUCCEEDED \| INCOMPLETE \| FAILED` in `scan_requests.status` | Use the returned names. Do **not** relabel `SUCCEEDED` as `COMPLETED`. (`COMPLETED` exists only for `ai_analyses.status`.) |
| `Idempotency-Key`, 409 conflict (API spec §3) | **Not implemented** | Prevent double submit in the UI (disable while pending); never auto-retry a run |
| Transactional outbox, relay, RabbitMQ, DLQ (05, 06, WI-1) | **Not implemented.** No `outbox_event` table; RabbitMQ only in an optional compose profile | No queue depth, DLQ or "published" indicators |
| Claim, lease, heartbeat, fencing token, reaper (07, WI-2) | **Not implemented.** No `scan_job` table | Show queued/running **age** from `createdAt`; a stale `QUEUED` is possible after a restart |
| `429` with `Retry-After` (API spec §6) | AI service raises 429 on budget/rate limits; no `Retry-After` header is set | Show "AI limit reached — try later" without a countdown |
| Request ID on every response (API spec §6, observability) | Not implemented | Error messages cannot show a reference ID |
| Gateway AuthN, per-service AuthZ (05, API spec §1) | Session resolved in shared library; every route calls `membership()` | Unchanged; UI role gating is convenience only |
| Audit log (observability §5) | `GET …/governance` returns `auditLogs[]` for AI/finding events | Governance view may list them; it is not a full audit trail |

## Proposal objectives vs implementation

| Proposal states | Repository reality | Treatment in design |
|---|---|---|
| Java/Spring Boot, JUnit/Mockito, Maven | Python 3/FastAPI services, pytest | Keep FastAPI; record as a documented deviation |
| Angular or React | React 18 + TypeScript + Vite | Matches |
| Dashboard with scan status, severity, **confidence**, remediation | Findings have no scanner confidence field; AI analyses return a confidence value | Show confidence only inside the labelled AI analysis |
| Dashboard showing **scan progress** | Status only | Status + age; no progress bar |
| Historical results and **basic trend visualisation** | No time-series endpoint; scan list has `createdAt` and `findingCount` | A per-scan findings chart over the latest 100 scans is honest; label its window |
| Agentic AI with tools (LangGraph), SAST/DAST correlation | Single-call advisory AI; no correlation | Future; do not imply autonomy or correlation |
| Asynchronous job processing (message broker) | In-process dispatch | Target (WI-1/WI-2) |
| Kubernetes, Prometheus/Grafana | Docker Compose; DigitalOcean Droplet; no observability stack | Target (WI-6) |
| Identify duplicated or related findings | `UNIQUE(scan_id, scanner, rule_id, location)` dedup within a scan; Insights "recurring rules" across scans | Show recurring rules from Insights; no cross-scan merge |

## Documentation discrepancies found (not edited; outside this frontend task)

- `README.md` lines 8 and 1018 link to `docs/acceptance.md`, which PR #11 deleted. Present on `7dcaffc`.
- `docs/design-docs/architecture-diagrams/README.md` links `../observability.md`, `architecture-gap-work-items.md` and `../../README.md`; the files are at `openspec/specs/observability/spec.md` (was `docs/observability.md`), `openspec/changes/architecture-gap-work-items/` (was `docs/exec-plans/architecture-gap-work-items.md`) and the repository root (three levels up).
- `openspec/changes/architecture-gap-work-items/` (was `docs/exec-plans/architecture-gap-work-items.md`) uses links relative to `docs/` from inside `docs/exec-plans/`; 25 relative links do not resolve.
- The API specification's paths omit `/api/v1` and the `projects/{project}` scope used by every real route.
- README says Owners "can change or remove members"; true for the API, but the UI has no control for it.
- README says Viewers may request AI analysis; `analyze_finding`/`analyze_scan` use `membership(..., write=True)`, so Viewers get 403. The "Explain with AI" button is not role-gated.
- `POST /api/v1/auth/login` returns the raw session `token` in its JSON body in addition to the cookie. The frontend ignores it (see `cloud-hosting.md`).
- `findings_service.list_findings` orders by `severity` text, so the server's first page is alphabetical (`CRITICAL`, `ERROR`, `HIGH`, `INFO`…), not by risk.
- `frontend/web/src/api/endpoints/findings.ts` `analysis()` sends GET to a POST-only route. It is unused.
- In the working tree, `AGENTS.md`, `frontend/web/AGENTS.md`, `CONTRIBUTING.md` and `README.md` already correct links from `skills/…` to `.apm/skills/…` (pre-existing edits, preserved).

## Frontend implementation constraints (engineering skill)

- One HTTP client (`src/api/client.ts`), one route table (`src/routes.ts`), no global store, no new styling framework; extend `src/styles/tokens.css`.
- Render scanner and AI output as plain text; never `dangerouslySetInnerHTML`.
- Checks: `npm run format`, `format:check`, `lint` (`--max-warnings=0`, jsx-a11y), `typecheck`, `test`, `build`.

## Observations that should shape the next design

- Dashboard overflows horizontally at 390 px (scan table minimum width); pre-existing.
- Colour contrast fails WCAG 2.2 AA on muted greys, the accent `#0875ed`, the succeeded badge and the medium severity badge (counts in `design-directions.md`).
- Text is often 9–11 px; the notifications bell is 24×19 px (WCAG 2.5.8).
- Project overview shows a computed "posture score" (`max(20, 100 − findings×8)`, `ProjectWorkspace.tsx` L184) that no API returns, a hard-coded "● Active" pill and "Local Engineering" label, and a disabled AWS ECR card for an unimplemented scanner. A redesign should drop or relabel these.
- Role defaults to VIEWER until projects load, so Editor controls flash disabled on first paint.
- "Scans in progress" can include stale `QUEUED` scans; show age.
- Severity needs a normalised label with the scanner-native value secondary ("High · ZAP HIGH", "High · Semgrep ERROR").
- Keep the demo provider label `demo · deterministic-v1` visible.

## Dev-toolchain advisory

`npm audit` (rechecked this pass) reports three advisories, all in the Vitest 3 dev toolchain: `vitest` and `tinypool` (critical) and `@vitest/mocker` (moderate). None ships in `dist/`. The only fix offered is a breaking upgrade to Vitest 5.0.3, not done here.
