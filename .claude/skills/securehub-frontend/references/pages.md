# Page rules

Only what the code does not make obvious. Routes, files, resources and tests: `routes.ts`, `projectData.ts` and `~/.local/bin/graphify query "<page>"`. The shared rules in [`../SKILL.md`](../SKILL.md) apply to every page.

Action-result messages (saved, created, queued, failed) clear themselves after 60 s through `useAutoDismiss` (`src/hooks/useAutoDismiss.ts`). Use it for every new one. Do not use it for state banners such as "AI unavailable", sign-in form errors, or values the user must copy (the one-time invite password).

## Login (`/login`)

- Visual source of truth for every later page; see [`securehub-visual-design`](../../../../.apm/skills/securehub-visual-design/SKILL.md).
- Logo: `<BrandLogo variant="lockup" height={56} />` on the white form panel, never on the photo. Below 1024 px the photo panel is hidden.
- Email/password works for providers `database` and `cognito`; any other provider shows a notice and disables the form. Target provider is AWS Cognito; `/v1/auth/challenge`, `/password/forgot` and `/password/reset` are planned, not in the backend yet (`docs/design-docs/frontend/screen-action-api-map.md`).
- Challenges: `SOFTWARE_TOKEN_MFA`, `SMS_MFA`, `EMAIL_OTP`, `NEW_PASSWORD_REQUIRED`. `MFA_SETUP` says enrolment is not available here; unknown challenges are rejected by `parseSignInResult`. The challenge session stays in an HttpOnly cookie.
- "Forgot password?" only when config `passwordReset` is true. No fake SSO, SAML, remember-me, sign-up or MFA enrolment.
- No static `<link rel=preload>` for the photo (`index.html` is shared by every route; measured no LCP gain). No 3D capability or journey images. Originals: `docs/design-docs/frontend/login-brand/source-originals/`.

## Projects (`/projects`)

- The shell loads the project list once (`projectsApi.list`); this page has no resources. Do not fetch details for every project.
- No second project switcher; the top bar switch is the shared control.

## Overview (`/projects/:id/overview`)

- Also the target of `/`, `/views/insights` and `/views/reports`.
- Do not add Overview-only API calls without adding them to `PROJECT_TAB_RESOURCES.Overview`.
- No invented statistics or compliance badges; show only API data. There is no Coverage limitations card.

## Scans (`/projects/:id/scans`)

- SAST takes approved public HTTPS GitHub repositories only; DAST needs an exact authorized HTTPS target. Never relax these in the UI.
- `VIEWER` is read-only. After a run, `reload()` page resources and let scan polling take over; do not refetch everything.
- Scan target links are named `<visible target>, inspect scan`.
- One way to change a configuration, frequency included: the row's Edit (pencil) action opens the full form. Do not add a separate frequency editor. Saving a duplicate source switches the form to editing the saved configuration.

## Findings (`/projects/:id/findings`)

- At most `FINDINGS_LIMIT` (100) per request; filters apply to the loaded list, and the page says so.
- Filtering stays in memory: `npm run test:perf` mocks 2,000 findings and requires the worst interaction <= 200 ms. Use `useDeferredValue` or windowed rows if that is exceeded.
- `VIEWER` cannot change review state or assignee.
- AI runs only on Ollama. The `ai` resource (`/ai-status`) reports availability; when it is unavailable, show `AI unavailable. <reason>` and disable AI actions (Explain with AI). Non-AI actions stay enabled.

## Project settings (`/projects/:id/settings`)

- Only `OWNER` sees membership and invitation controls. Everyone manages their own notification preferences.
- Partial member-load failures are listed (`Could not load members for: …`), not hidden. Do not show people outside projects the caller can open.
- Telegram linking returns a URL only.

## Integrations (`/projects/:id/views/integrations`)

- Read-only status; configuration lives in `.env` and `./scripts/local_setup/securehub configure integrations`.
- Do not claim OAuth flows that do not exist; the info alert says external authorization is not implemented.
- Rows, not cards: integrations and Service health both use `StatusRow` (`src/components/StatusRow.tsx`), status as icon + text.
- Each item appears once. Integration rows carry their own live status (AI = Ollama availability, Telegram = token + service health, S3 = real MinIO probe). Service health lists only platform pieces without an integration row: gateway, backend services, PostgreSQL, RabbitMQ, Redis. There is no Microsoft OIDC.
- Service health (`/service-health`, projects service) is Owner-only: the API returns 403 to others and `projectData` turns that into a hidden list. Redis and MinIO are optional (`future-infrastructure` profile), so they show "Not running (optional)", never "Down". Never show internal URLs or hosts.

## Knowledge base (`/projects/:id/views/knowledge-base`)

- Project references: `OWNER` or `EDITOR`. Global references: only when the API returns `globalDocuments.canManage`. A global reference supersedes a duplicate project reference.
- The backend fetches, validates and hashes references; never fetch or render their contents in the browser.
