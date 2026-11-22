# Screen and action to API map

Read-only inspection against **`origin/master` `7dcaffc`** (verified with `git ls-remote`) plus the reverted frontend tree. PR #11 changed only `docs/`, so every route and field below was re-checked against code identical to the previous baseline `20cfb06`. Backend files were not edited. Server validation and membership remain authoritative.

Endpoints described only in `openspec/specs/api/spec.md` (was `docs/design-docs/api-specification.md`) and the architecture package (target, not implemented) are listed separately under "Target-only endpoints". They must not appear as working UI.

Journey order follows domain relationships: identity → project membership → source → scan profile → scan request → findings → advisory AI. It does not follow backend folder names.

Companion: `product-understanding.md`, `design-directions.md`, `wireframes/index.html`.

## How to read this map

| Column | Meaning |
|---|---|
| Goal | What the user is trying to finish |
| Screen / action | Current UI surface |
| API | Method and path as called by `frontend/web/src` (`/api` prefix added by `src/api/client.ts`) |
| Inputs | Request body or query the UI actually sends |
| Response used | Fields the UI reads |
| Who | Backend membership: any member, write (Editor/Owner), or owner |
| States | Loading / empty / error / permission behaviour today |
| Kind | `API` or `local` (no request) |

Partial-failure rule: `App.tsx` `loadProject` uses `Promise.all` over 16 reads. If one fails, none of that batch is applied and a single banner shows. Later polls (`loadLiveProject`, `useScans`) are independent and can succeed while the first load stays failed. Do not treat the batch as one backend transaction.

## Local interactions (no API)

| Goal | Screen / action | Behaviour | Notes |
|---|---|---|---|
| Move between pages | Sidebar, project tabs | `navigate` via `src/routes.ts` | Deep links work if the static host returns `index.html` |
| Remember last project | After project pick | `localStorage.project` (id only) | Not an access control; backend membership is |
| Filter / sort findings | Findings tools | Component state | Lost on leave; `?finding=` is kept. Proposed: put `state`, `q`, `sort` in the query string |
| Filter / sort scans | Scan history | Component state; `?scanDetail=` for the drawer | `?scan=` on Findings is the scan-scoped list |
| Search palette | Top bar | Filters already-loaded projects, scans, findings | No search endpoint. Exact finding hits set `?finding=` |
| Collapse nav, mobile sheet, skip link | Shell | CSS and focus management | Skip link kept from the revert |
| Export findings JSON | Findings | `Blob` + object URL of the filtered in-memory list | Not a report API |
| Show / hide password | Sign-in | Local toggle | — |
| Theme / density | Proposed | `localStorage` non-sensitive preference | Not implemented |
| Keyboard list cursor | Proposed | `j` / `k` / Enter / Escape | Not implemented |

## Authentication

| Goal | Screen / action | API | Inputs | Response used | Who | States | Source |
|---|---|---|---|---|---|---|---|
| See whether login is available | Sign-in mount | `GET /v1/auth/config` | — | `provider`, `passwordChange`, Cognito `passwordReset` and opt-in `signUp` | Public | Failure → “Authentication service is unavailable.” Database or Cognito form follows the selected provider | `authentication.ts`, `backend/services/authentication/routes.py` |
| Sign in | Sign-in submit | Database: `POST /v1/auth/login`; Cognito: browser SDK then `POST /v1/auth/cognito/session` | Database `{ email, password }`; Cognito `{ idToken }` after the full Cognito flow | `securehub_session` HttpOnly cookie and `{ user, expiresAt }`; Cognito token is not returned | Public | Busy disables submit; field error; 401 invalid credentials; 503 Cognito not configured | `LoginPage.tsx`, `authentication.ts`, `auth_service.py` |
| Answer a Cognito challenge | Verification / new-password / MFA selection step | Cognito browser SDK | Code, new password, or selected MFA factor | Next challenge, or completed sign-in followed by the SecureHub session exchange | Cognito challenge state stays in memory | “Verifying…”; provider message; Back to sign in | `ChallengeForm.tsx`, `cognito.ts` |
| Request a reset code | Forgot password | Cognito browser SDK | `{ email }` | Cognito sends a code | Public; shown only when config `passwordReset: true` | “Send a new code” resends | `PasswordResetForm.tsx`, `cognito.ts` |
| Reset the password | Choose a new password | Cognito browser SDK | `{ email, code, newPassword }` | Returns to sign-in with a success notice | Public | Mismatch caught client-side; provider message | `PasswordResetForm.tsx`, `cognito.ts` |
| Restore session | App ready | `GET /v1/auth/me` | SecureHub cookie | `id`, `email`, `displayName`, `provider` | Session | 401 → `/login` with React Router `state.from` (path + search). Not a `?next=` query | `AuthProvider.tsx`, `App.tsx` |
| Sign out | Top bar | `POST /v1/auth/logout` | SecureHub cookie | 204; cookie deleted and server session revoked | Session | Button shows “Signing out…”; UI clears `user`/`project` even if the call fails | `App.tsx`, `AuthProvider.tsx` |
| Change password | Top bar key icon → dialog | `POST /v1/auth/password/change` | `{ currentPassword, newPassword }` (each ≥ 8) | 204; the user's other sessions are revoked, this one stays | Database provider; hidden for Cognito accounts | Mismatch and same-password caught client-side; wrong current password → 400 “Current password is incorrect.” (not 401, so the session survives) | `ChangePasswordDialog.tsx`, `auth_service.py` (`change_password`) |

Database provider: no signup or password reset exists — those remain Owner invitations. Cognito sign-up appears whenever the Cognito provider is active; a completed Cognito sign-in exchanges its verified ID token for the same server-side session cookie used by SecureHub APIs. New Cognito users gain project membership only from a pending invitation for their verified email; registration never grants Owner by itself.

## Projects and membership

| Goal | Screen / action | API | Inputs | Response used | Who | States | Source |
|---|---|---|---|---|---|---|---|
| List workspaces | Projects, header switcher | `GET /v1/projects` | — | `id`, `name`, `role` | Signed-in user; membership filtered | Empty → create form; error banner | `projects.ts`, `project_service.py` |
| Create project | Projects “New project” dialog | `POST /v1/projects` | `{ name }` 2–120 chars | Created project; UI then `choose(id)` | Any signed-in user | Dialog error; name kept; refresh-fail is not a second create | `ProjectsPage.tsx` |
| Select registered users at create | **Not implemented** | No application-wide user directory | — | — | — | Dialog: “Member selection is not available in this version.” | `routes.py`, `project_service.py`, `models.py`, `security.py` () |
| Open project | Tile / switcher | local navigate | — | Loads the project batch below | Member | Unknown id → 403 on the batch | `routes.ts` |
| Project overview counts | Dashboard (also unused fields) | `GET /v1/projects/{id}/dashboard` | — | `role`, `scanCount`, `severityCounts`, `limitations[]` | Member | The page currently derives KPIs from the findings/scans arrays, not these counts | `projects/routes.py` |
| Team list | Settings | `GET /v1/projects/{id}/members` | — | `members[]`, `invitations[]` | Member | — | `projects/routes.py` |
| Invite / add member | Settings | `POST /v1/projects/{id}/invitations` | `{ email, role }` | Invitation; may return a one-time password | Owner | No email is sent | `SettingsPage.tsx` |
| Change / remove member | **Not in UI** | `PUT` / `DELETE …/members/{user_id}` exist | `{ role }` | updated / 204 | Owner | A design may add these Owner-only controls without backend change; confirm before destructive remove | `projects/routes.py` L68–86; `SettingsPage.tsx` calls only `invitations` |

Prerequisite for every later project action: the user is in `project_members`.

Registered-user picker — not implemented. Read-only check of `routes.py`, `project_service.py`, `models.py`, and `security.py` on 11 October 2026: `POST /v1/projects` accepts `{name}` only; members/invitations are per-project; inviting an unknown email in database auth can create an account; there is no user directory. The dialog says “Member selection is not available in this version.” No `/users` call, no scraped memberships, no silent invitations.

## Sources

| Goal | Screen / action | API | Inputs | Response used | Who | States | Source |
|---|---|---|---|---|---|---|---|
| List repositories | Sources | `GET /v1/projects/{id}/repositories` | — | `id`, `name`, `defaultBranch`, `cloneUrl` | Member | Empty → “Add a public GitHub repository” | `ProjectWorkspace.tsx` |
| Register repository | Sources form | `POST /v1/projects/{id}/repositories` | `{ name, clone_url, default_branch }` | Created source | Editor/Owner | Validation error beside form; input kept | `models.RepositoryIn` |
| Detect the default branch | Sources form, once the URL is a public GitHub repository | `GET /v1/projects/{id}/repositories/default-branch?clone_url=…` | `clone_url` | `{ defaultBranch }` read from GitHub by the API | Member | GitHub unreachable or rate limited → the branch field stays manual; the form never invents a branch | `projects/routes.py`, `useDetectedDefaultBranch.ts` |
| Change the stored branch | Saving a scan configuration for an existing source | `PATCH /v1/projects/{id}/repositories/{repositoryId}` | `{ default_branch }` | Updated source | Editor/Owner | Shown before saving: “Saving changes the stored branch to X” | `RepositoryBranchIn` |

Unsupported in UI and API: private GitHub, GitHub App, file upload.

## Scan configuration and launch

| Goal | Screen / action | API | Inputs | Response used | Who | States | Source |
|---|---|---|---|---|---|---|---|
| See available scanners | Scans “Scan type” dropdown | `GET /v1/projects/{id}/scan-types` | — | `id`, `label`, `description`, `targetKind`, `configured` | Member | Empty metadata → unavailable. Unconfigured options stay disabled; `configured` is not worker health | `scans/routes.py`, `ScansPage.tsx` |
| List profiles | Saved configurations | `GET /v1/projects/{id}/scan-profiles` | — | Profile fields | Member | Empty → “No saved configurations” | |
| Reconcile a SAST source | Save scan configuration (internal) | `GET /v1/projects/{id}/repositories`, then optional `POST` or `PATCH` | `{ name, clone_url, default_branch }`; `{ default_branch }` to correct a stored branch | Existing or created `{ id, cloneUrl, defaultBranch }` | Editor/Owner | Failed list ≠ new source. Exact `cloneUrl` match only. A stored branch that differs from the form is updated before the profile is saved | `projects/routes.py`, `saveScanConfiguration.ts` |
| Create SAST/DAST profile | One save action | `POST /v1/projects/{id}/scan-profiles` | Type-specific `ScanProfileIn` | Created profile | Editor/Owner | 409 / existing source → “already has a scan configuration” + Edit frequency. Partial: repo saved, profile failed keeps the id | `models.py` |
| Edit frequency | Saved-row popup | `PUT /v1/projects/{id}/scan-profiles/{id}` | Full `ScanProfileIn` including unchanged `enabled`, source, authorization | Recalculated `nextRunAt` | Editor/Owner; Viewer read-only | Cancel leaves values. Frequency change does not run or resume | `FrequencyEditor.tsx` |
| Pause / resume schedule | Stop future scans / Resume | `PUT` same body with `enabled` flipped | — | Editor/Owner | “Future scheduled scans stopped.” Manual-only rows say “Manual only”, not “Paused” | Local scheduler only |
| Start scan | Run now | `POST /v1/projects/{id}/scan-profiles/{profileId}/run` | — | `{ requestId, status: "QUEUED" }` (202) | Editor/Owner | That row shows “Queuing…”. Other rows stay usable. No cancel, no percent | `scans/routes.py` |
| Alternate launch | Not used by UI | `POST /v1/projects/{id}/scans` | `{ target_type, target }` | `{ requestId, jobIds, status }` | Editor/Owner | Keep using profiles so authorization and target kind stay validated | `ScanIn` |
| Monitor jobs | Overview Scan history (project) and workspace Scans view | `GET /v1/projects/{id}/scans` | — | `id`, `targetType`, `target`, `status`, `createdAt`, `completedAt`, `failureReason`, `findingCount`, `scannerWarnings` (`count`, `syntax`, `timeouts`, `other`) (max 100) | Member | Polled while QUEUED/RUNNING (1.5s) else 5s; hidden tab stops. Status only — no percent. Counts are of the loaded window | `useScans.ts`, `ProjectWorkspace.tsx` |
| Open one scan’s findings | View results | local | sets `?scan=` on Findings | — | Member | “View” disabled until a final status. `?scanDetail=` on the Scans tab is redirected to Overview | `ScanHistory.tsx` |

Statuses the API can return: `QUEUED`, `RUNNING`, `SUCCEEDED`, `INCOMPLETE`, `FAILED`. A scan that finished and ingested findings is `SUCCEEDED` (badge “Completed”) even when it carries `scannerWarnings`; show those counts as a coverage note in the drawer. `INCOMPLETE` is for error-level scanner problems and still opens its findings. The worker contract's `CANCELLED` outcome is stored as `FAILED` (`scans_service.py` L381–382). The architecture's `CLAIMED`, `COMPLETED`, `CANCELLED`, `TIMED_OUT` are target names; do not substitute them for returned values. There is **no cancel endpoint** and **no idempotency key**: disable Run while its request is pending and never auto-retry it.

Prerequisite: SAST needs a repository; DAST needs an authorized URL profile. An unconfigured scan type cannot be launched.

## Findings and evidence

| Goal | Screen / action | API | Inputs | Response used | Who | States | Source |
|---|---|---|---|---|---|---|---|
| List findings | Findings, dashboard KPIs | `GET /v1/projects/{id}/findings` | UI sends none. Server default `limit=50`, `offset=0`, optional `severity` | `id`, `scanId`, `scanner`, `ruleId`, `title`, `severity`, `location`, `reviewState`, `assignee`, `evidence` (no confidence, no timestamps) | Member | Empty project vs empty filter must be distinguished in the next design. **Silent cap: only the first 50 findings load**, ordered by severity *text* (alphabetical), so the first page is not "worst first". Frontend can pass `limit=100` (server max) and page with `offset` without a backend change | `findings_service.py` L71–106 |
| Open evidence | Row / search / `?finding=` | local + already-loaded row | — | Drawer; Escape closes; `?finding=` remains shareable | Member | Empty drawer: “Select a finding…” | `FindingsPage.tsx` |
| Change review state | Needs review / To fix / Accept | `PATCH /v1/projects/{id}/findings/{id}` | `{ review_state }` ∈ `NEEDS_REVIEW` \| `TO_FIX` \| `ACCEPTED` | `{ id, reviewState, assignee }` then full reload | Editor/Owner | Viewer: controls hidden. 403 → message. Current state button disabled | `FindingDetail.tsx`, `FindingUpdateIn` |
| Assign member | Assign reviewer | `PATCH` same | `{ assignee }` email of a current member | Same | Editor/Owner | 400 if not a member | |
| Add comment | **Not in UI** | `POST …/findings/{id}/comments` | `{ body }` 1–4000 | `{ id }` | Editor/Owner | **No GET comments.** A form could POST and confirm, but a comment history cannot be shown without a new endpoint | `findings/routes.py` |
| Export snapshot | Export | local | filtered array | — | Member | Includes evidence already in memory | |

There is no `FALSE_POSITIVE` state. AI may *discuss* false positives; humans set `ACCEPTED` or leave `NEEDS_REVIEW`.

## AI, insights, reports

| Goal | Screen / action | API | Inputs | Response used | Who | States | Source |
|---|---|---|---|---|---|---|---|
| Load stored analysis | Finding detail mount | `GET /v1/projects/{id}/analyses?finding_id=` | query | First `COMPLETED` item: provider, model, result, limitations | Member | Loading; error; empty → prompt to request | `FindingDetail.tsx` |
| Request / refresh analysis | “Explain with AI” | `POST /v1/projects/{id}/findings/{id}/analysis` optional `?force=true` | — | Analysis object | **Editor/Owner** (`write=True`). README incorrectly says Viewer may request | Busy label; error. Not streaming. Current UI shows the button to Viewers — they will get 403 | `ai-analysis/routes.py` |
| Project chat | AI Assistant | `GET …/ai/conversations`; `GET …/messages`; `POST …/ai/chat` | `{ question, finding_id? }` | Messages; “citations” = every supplied context finding | Member to read; chat write path as implemented | Cancel in-flight; optimistic rollback; loading announced | `AIAssistantPage.tsx` |
| Provider / guardrails | Guardrails | `GET`/`PUT …/ai-settings`; `GET …/ai-guardrails` (read-only, values from `.env`) | Provider id | `canManage`, providers, selected; guardrail values | Provider: owner to change; guardrails: `.env` only | Everyone reads | `models.AISettingsIn` |
| Insights | Insights | `GET …/insights` | — | Counts from DB | Member | No invented trends | |
| Governance log | Insights / Settings | `GET …/governance` | — | `auditLogs[]` | Member | | |
| Reports JSON | Reports | local snapshot of loaded data | — | Download | Member | “Configure a verification scan” navigates to Scans — not an auto-retest | `ReportsPage.tsx` |

AI is advisory. It cannot change review state, start scans, or grant access. Label provider/model (including `demo · deterministic-v1`). Do not call context findings “citations” of model use.

## Notifications and Telegram

| Goal | Screen / action | API | Inputs | Response used | Who | States | Source |
|---|---|---|---|---|---|---|---|
| Inbox | Bell | `GET /v1/projects/{id}/notifications` | — | preferences + items | Member | Empty inbox | `notifications/routes.py` |
| Mark one / all read | Panel | `PATCH …/notifications/{id}`; `POST …/read-all` | — | — | Member | | |
| Preferences | Settings | `PUT …/notification-preferences` | in_app, telegram, scan_completed, high_findings | — | Member (own prefs) | | |
| Telegram status / link / unlink | Settings | `GET`/`POST …/telegram/link`/`DELETE …/telegram` | — | configured, connected | Member | Bot token is server-side | `telegram/routes.py` |
| Integrations catalogue | Integrations | `GET …/integrations` | — | configured flags from env | Member | No Slack/Teams/email send | |

Webhook `POST /api/v1/telegram/webhook` is not a UI action.

## Composed flows (not atomic)

| User journey | Calls | If something fails |
|---|---|---|
| First project visit | 16 parallel GETs in `loadProject` plus `GET /v1/projects` | Whole batch discarded; retry is “reload the page” / error banner. One 403 (wrong project) looks like a total outage |
| Create project then open it | `POST /v1/projects` then navigate + batch | Project can exist while the batch fails; user can retry open |
| Add source then scan | `POST` repository, then `POST` profile (one form). `POST …/run` stays a separate Run now | Sequential, not atomic. Failed list does not create. 409 reconciles. Repo success + profile failure retains the id and retries only the profile. Refresh failure after save offers read retry |
| Run then watch | `POST …/run` then poll `GET …/scans` and findings | Queue can succeed while findings still empty; show QUEUED/RUNNING with age, not a percent |
| Triage then reload | `PATCH` finding then `loadProject`/`reload` | PATCH can succeed and reload fail — keep the optimistic state visible and offer retry |
| Explain with AI | `GET analyses` then optional `POST analysis` | GET failure still allows POST; POST 403 for Viewers |

## Permission reminder (code, not README)

`membership(..., write=True)` rejects Viewers. `owner=True` requires Owner. Any signed-in user can create a project and becomes its Owner. `tests/unit/test_role_access_matrix.py` locks this table in.

| Action | Viewer | Editor | Owner |
|---|---|---|---|
| View projects, overview, metrics, recent activity | Yes | Yes | Yes |
| View scan configurations, schedules, history and details | Yes | Yes | Yes |
| Add a repository or change its branch | 403 | Yes | Yes |
| Create, edit, enable, pause or delete scan configurations and schedules | 403 | Yes | Yes |
| Run or cancel scans | 403 | Yes | Yes |
| Configure and confirm DAST target authorization | 403 | Yes | Yes |
| View, search and filter findings, evidence and existing AI advice | Yes | Yes | Yes |
| Export filtered findings and analysis (client-side) | Yes | Yes | Yes |
| Assign a reviewer, change review state, accept a finding, comment | 403 | Yes | Yes |
| Request a new AI explanation (`POST …/analysis`) | 403 | Yes | Yes |
| Project AI chat (answers from project data only, never acts) | Yes | Yes | Yes |
| View people and their roles | Yes | Yes | Yes |
| Invite, change roles, remove members | 403 | 403 | Yes |
| Own notification preferences, mark read, link Telegram | Yes | Yes | Yes |
| Change own password, sign out | Yes | Yes | Yes |

A role change, removal or invitation that would leave a project without an Owner returns 409.

## Backend limitations the UI must not fake

| Desired interaction | Backend today | Frontend alternative |
|---|---|---|
| False-positive state | Not in `FindingUpdateIn` | Use Accept, or leave Needs review; show AI assessment as text |
| Comment thread | POST only | Do not render a fake history. Optional: POST-and-confirm without a list |
| More than 50 findings | `limit`/`offset` exist, unused | Send `limit=100`; if 100 returned, say “Showing the first 100. Narrow filters or open a scan.” |
| Progress percent | Not returned | “Running · started 4 min ago” |
| Search index | None | Client filter of loaded data |
| CSV/PDF/email report | None | Existing JSON export |
| Auto retest linkage | None | Navigate to Scans (“Configure a verification scan”) |
| Correlation / extra scanner types | Only registered `scan-types` | Hide unregistered types |

Internal `/api/internal/*` routes are worker-only. The browser must not call them.

`src/api/endpoints/findings.ts` `analysis()` issues a GET to the POST-only analysis route and is unused; `FindingDetail.tsx` calls the route directly with POST.

## Target-only endpoints (architecture package; not implemented at `7dcaffc`)

| Target endpoint / behaviour | Source | What exists instead | UI rule |
|---|---|---|---|
| `GET /scans/{scan_id}` | API spec §2 | `GET /v1/projects/{id}/scans` (latest 100) | Scan detail from the list; older scans are not openable — say so |
| `GET /scans/{scan_id}/findings` | API spec §2 | Project findings list; client-side `?scan=` filter | Show "Showing findings for this scan from the latest N loaded" when capped |
| `GET /findings/{finding_id}` | API spec §2 | Loaded list lookup by `?finding=` | If not loaded: "This finding is not in the current results" + link to all findings |
| `POST /scans/{scan_id}/cancel` | API spec §4 | — | No Cancel control |
| `POST /scans/{scan_id}/ai-summary` | API spec §2 | `POST /v1/projects/{id}/scans/{scan_id}/analysis` (Editor/Owner, not Viewer) | Gate by role; not wired in UI today |
| `POST /findings/{finding_id}/ai-summary` (Viewer) | API spec §2 | `POST /v1/projects/{id}/findings/{finding}/analysis` (Editor/Owner) | Hide or disable for Viewers with an explanation |
| `Idempotency-Key`, 409 | API spec §3 | — | Pending-disable on every create/run |
| `429` + `Retry-After` | API spec §6 | AI returns 429 without the header | Plain "limit reached" message |
| Request ID on responses | API spec §6 | — | No reference ID in error UI |
| Claim/lease/heartbeat state | 07 | — | Status + age only |
