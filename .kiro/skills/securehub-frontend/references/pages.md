# Page rules

Only what the code does not make obvious. Routes, files, resources and tests: `routes.ts`, `projectData.ts` and `~/.local/bin/graphify query "<page>"`. The shared rules in [`../SKILL.md`](../SKILL.md) apply to every page.

## Login (`/login`)

- Visual source of truth for every later page; see [`securehub-visual-design`](../../../../.apm/skills/securehub-visual-design/SKILL.md).
- Logo: `<BrandLogo variant="lockup" height={56} />` on the white form panel, never on the photo. Below 1024 px the photo panel is hidden.
- Email/password works for providers `database` and `cognito`; any other provider shows a notice and disables the form. Target provider is AWS Cognito; `/v1/auth/challenge`, `/password/forgot` and `/password/reset` are planned, not in the backend yet (`docs/design-docs/frontend/screen-action-api-map.md`).
- Challenges: `SOFTWARE_TOKEN_MFA`, `SMS_MFA`, `EMAIL_OTP`, `NEW_PASSWORD_REQUIRED`. `MFA_SETUP` says enrolment is not available here; unknown challenges are rejected by `parseSignInResult`. The challenge session stays in an HttpOnly cookie.
- "Forgot password?" only when config `passwordReset` is true. No fake SSO, SAML or remember-me.
- Cognito mode (PR #13): on only when `VITE_COGNITO_USER_POOL_ID` and `VITE_COGNITO_USER_POOL_CLIENT_ID` are set at build (`cognitoEnabled`, `src/config/cognito.ts`) and the backend runs `AUTH_PROVIDER=cognito`. Amplify signs in (password, TOTP MFA) with in-memory token storage, then `POST /v1/auth/cognito/session` exchanges the ID token for the normal HttpOnly session and Amplify signs out. Session restore, sign-out and every API call stay on the SecureHub session. `/register`, `/confirm-email`, `/setup-mfa`, `/mfa` exist only in this mode; Change password is hidden.
- Never store Cognito tokens in browser storage. Load Amplify only through `loadCognitoApi()` or the lazy auth pages; it has its own 40 KB budget and must never reach initial JS.
- Cognito pages use `AuthShell` (the login layout), `StepHeading` and the `LoginFields` inputs. Copy in this mode must not claim workspace-granted accounts.
- No static `<link rel=preload>` for the photo (`index.html` is shared by every route; measured no LCP gain). No 3D capability or journey images. Originals: `docs/design-docs/frontend/login-brand/source-originals/`.

## Projects (`/projects`)

- The shell loads the project list once (`projectsApi.list`); this page has no resources. Do not fetch details for every project.
- No second project switcher; the top bar switch is the shared control.

## Overview (`/projects/:id/overview`)

- Also the target of `/`, `/views/insights` and `/views/reports`.
- Do not add Overview-only API calls without adding them to `PROJECT_TAB_RESOURCES.Overview`.
- No invented statistics or compliance badges; show only API data and stated limitations.

## Scans (`/projects/:id/scans`)

- SAST takes approved public HTTPS GitHub repositories only; DAST needs an exact authorized HTTPS target. Never relax these in the UI.
- `VIEWER` is read-only. After a run, `reload()` page resources and let scan polling take over; do not refetch everything.
- Scan target links are named `<visible target>, inspect scan`.
- A scan is active (fast polling, elapsed time, detail-sheet progress message) while its status is `QUEUED`, `RUNNING`, `RETRY_WAIT`, `PROCESSING_RESULTS` or `CANCELLATION_REQUESTED`. Use `isActiveScan()` from `features/scans/scanStatus.ts`; never repeat the list. There is no cancel action in the console yet.

## Findings (`/projects/:id/findings`)

- At most `FINDINGS_LIMIT` (100) per request; filters apply to the loaded list, and the page says so.
- Filtering stays in memory: `npm run test:perf` mocks 2,000 findings and requires the worst interaction <= 200 ms. Use `useDeferredValue` or windowed rows if that is exceeded.
- `VIEWER` cannot change review state or assignee.

## Project settings (`/projects/:id/settings`)

- Only `OWNER` sees membership and invitation controls. Everyone manages their own notification preferences.
- Partial member-load failures are listed (`Could not load members for: …`), not hidden. Do not show people outside projects the caller can open.
- Telegram linking returns a URL only.

## Policies (`/policies`)

- Static, workspace-wide. List only controls the backend really enforces.

## Integrations (`/projects/:id/views/integrations`)

- Read-only status; configuration lives in `.env` and `./scripts/local_setup/securehub configure integrations`.
- Do not claim OAuth flows that do not exist; the info alert says external authorization is not implemented.

## Knowledge base (`/projects/:id/views/knowledge-base`)

- Project references: `OWNER` or `EDITOR`. Global references: only when the API returns `globalDocuments.canManage`. A global reference supersedes a duplicate project reference.
- The backend fetches, validates and hashes references; never fetch or render their contents in the browser.

## AI assistant (`/projects/:id/views/ai-assistant`)

- The message log has a fixed height (`clamp(280px, 50vh, 560px)`); under 1100 px the conversation list is 176 px. This keeps CLS at 0.
- Disable the composer while loading; never hide or move it.
