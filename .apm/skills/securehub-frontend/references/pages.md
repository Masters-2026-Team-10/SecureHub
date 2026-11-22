# Page rules

Only what the code does not make obvious. Routes, files, resources and tests: `routes.ts`, `projectData.ts` and `~/.local/bin/graphify query "<page>"`. The shared rules in [`../SKILL.md`](../SKILL.md) apply to every page.

Action-result messages (saved, created, queued, failed) go through `const notify = useToast()` (`src/components/Toaster.tsx`): `notify(message, "info" | "success" | "danger", actions?)`. Toasts render in one fixed region and dismiss after `TOAST_LIFETIME_MS`. Keep inline: field validation next to its field, sign-in errors, page-load errors and values the user must copy (the one-time invite password). Page tests render with `{ wrapper: ToastProvider }`.

## Login (`/login`)

- Visual source of truth for every later page; see [`securehub-visual-design`](../../securehub-visual-design/SKILL.md).
- Logo: `<BrandLogo variant="lockup" height={56} />` on the white form panel, never on the photo. Below 1024 px the photo panel is hidden.
- Email/password works for providers `database` and `cognito`; any other provider shows a notice and disables the form. Target provider is AWS Cognito; `/v1/auth/challenge`, `/password/forgot` and `/password/reset` are planned, not in the backend yet (`docs/design-docs/frontend/screen-action-api-map.md`).
- Challenges: `SOFTWARE_TOKEN_MFA`, `SMS_MFA`, `EMAIL_OTP`, `NEW_PASSWORD_REQUIRED`. `MFA_SETUP` with a Cognito `setupUri` shows authenticator enrolment (`TotpSetupForm`: lazy QR via `qrcode.react`, manual setup key, code → `confirmSignIn` verifies the TOTP and signs in); without one it keeps an honest "contact your workspace owner" message. Unknown challenges are rejected by `parseSignInResult`. The challenge session stays in an HttpOnly cookie.
- "Forgot password?" only when config `passwordReset` is true. "Create an account" only when config `signUp` is true (Cognito self-registration, opt-in via `VITE_COGNITO_SIGNUP`): `SignUpForm` is a login-card step — email, password, an emailed confirmation code, then sign-in.
- "Continue with your organization" is a real Cognito hosted-UI redirect (`identity_provider=Google`), shown only when the backend reports Cognito and `VITE_COGNITO_GOOGLE_LOGIN=true`. The on-demand `cognitoOAuth.ts` builds the request with an OAuth `state` and a PKCE `S256` challenge, checks the state on return, exchanges the code with the verifier, and clears the callback from the address bar; the backend still verifies the token before issuing the session cookie. The app client must list the exact callback URLs (`<origin>/`) and allow the authorization-code grant. No fake SSO, SAML or remember-me.
- No static `<link rel=preload>` for the photo (`index.html` is shared by every route; measured no LCP gain). No 3D capability or journey images. Originals: `docs/design-docs/frontend/login-brand/source-originals/`.

## Projects (`/projects`)

- The shell loads the project list once (`projectsApi.list`); this page has no resources. Do not fetch details for every project.
- No second project switcher; the top bar switch is the shared control.
- A project id drives API requests only after `projectsApi.list` confirms the account belongs to it. `localStorage.project` is a preference among accessible projects, never a fallback: an id left by a previous account would 403 every shell request on the next sign-in.

## Overview (`/projects/:id/overview`)

- Also the target of `/`, `/views/insights` and `/views/reports`.
- Do not add Overview-only API calls without adding them to `PROJECT_TAB_RESOURCES.Overview`.
- No invented statistics or compliance badges; show only API data.

## Scans (`/projects/:id/scans`)

- SAST takes approved public HTTPS GitHub repositories only; DAST needs an exact authorized HTTPS target. Never relax these in the UI.
- The default branch is read from GitHub by the API (`repositories/default-branch`), never guessed: a hard-coded `main` fails every clone of a `master` repository. Detection must not overwrite a branch the user typed, and saving a source on another branch must update that source after showing it will change.
- A scan that finished and imported findings is Completed even when the scanner reports per-file parse warnings or rule timeouts. Show `scannerWarnings` as a coverage note in the scan drawer, never as a failure; `INCOMPLETE` means the scanner reported error-level problems, and its findings stay viewable.
- `VIEWER` is read-only. After a run, `reload()` page resources and let scan polling take over; do not refetch everything.
- Cancel lives in the scan drawer for `QUEUED`, `RUNNING` and `RETRY_WAIT` only; `PROCESSING_RESULTS` cannot be cancelled. `ScanHistory` shows it only when given `onCancel`, so leave it out for `VIEWER`.
- Scan target links are named `<visible target>, inspect scan`.
- A SAST scan stores its repository id as the target, so every scan of that source carries the same UUID. Show the repository name, not the raw id; keep the id only as the fallback when the source is no longer in the loaded list.
- The row's Edit (pencil) action opens the full form for every field, frequency included. Saving a duplicate source switches the form to editing the saved configuration.

## Findings (`/projects/:id/findings`)

- At most `FINDINGS_LIMIT` (100) per request; filters apply to the loaded list, and the page says so.
- Filtering stays in memory: `npm run test:perf` mocks 2,000 findings and requires the worst interaction <= 200 ms. Use `useDeferredValue` or windowed rows if that is exceeded.
- `VIEWER` cannot change review state or assignee.
- The AI advisory section appears only when there is an advisory: a stored `COMPLETED` one loads with the finding, a new one only after "Explain with AI" succeeds. While busy the button reads "Analyzing…"; a failure shows only the generic toast and no section.

## Project settings (`/projects/:id/settings`)

- Only `OWNER` sees membership and invitation controls. Everyone manages their own notification preferences.
- Removing access asks for confirmation in the person's access dialog. Never offer it on the caller's own row: the API refuses it, and a project must keep at least one Owner (409).
- Partial member-load failures are listed (`Could not load members for: …`), not hidden. Do not show people outside projects the caller can open.
- Telegram linking returns a URL only.
