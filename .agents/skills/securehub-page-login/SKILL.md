---
name: securehub-page-login
description: Use when changing the SecureHub sign-in page: layout, logo lockup, photo panel, slogan, form fields, auth copy, or login images under frontend/web/src/auth/.
---

# SecureHub Login page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/login` (signed-out users are redirected here and returned to their original address after sign-in).
- `frontend/web/src/auth/LoginPage.tsx` (step state), `LoginStory.tsx` (photo panel), `SignInForm.tsx`, `ChallengeForm.tsx`, `PasswordResetForm.tsx`, `LoginFields.tsx`, `StepHeading.tsx`
- `frontend/web/src/auth/AuthProvider.tsx`
- `frontend/web/src/api/endpoints/authentication.ts`
- `.login*` rules in `src/styles/shell.css`
- `frontend/web/src/assets/login-story.webp` (login-only photo)

## Data

`GET /v1/auth/config` (provider, optional `passwordReset`) and `POST /v1/auth/login`. The target provider is AWS Cognito with email and password; the planned `POST /v1/auth/challenge`, `/v1/auth/password/forgot` and `/v1/auth/password/reset` are not in the backend yet (see `docs/design-docs/frontend/screen-action-api-map.md`). Session is an HttpOnly cookie; nothing goes to browser storage. Sign-in prefetches the workspace chunk (`PAGE_LOADERS.workspace`).

## Roles

Public page. No project data.

## Layout and states

- Desktop: navy-tinted photo panel (large left-aligned two-line slogan, three capability rows with Lucide icons, Overview -> Scans -> Findings pills, trust row of three checked items that wrap whole, never mid-phrase) beside a white form panel.
- Logo: `<BrandLogo variant="lockup" height={56} />` at the top of the white form panel, 32 px gap below. Never on the photo.
- Below 1024 px the photo panel is hidden; logo + form only.
- Errors: `Authentication service is unavailable.` or the server message; the form stays usable.
- Email/password sign-in is enabled for providers `database` and `cognito`; any other provider shows a notice and disables the form.
- Steps: sign-in -> optional challenge (`SOFTWARE_TOKEN_MFA`, `SMS_MFA`, `EMAIL_OTP` code; `NEW_PASSWORD_REQUIRED` new password) -> session. `MFA_SETUP` says enrolment is not available here and offers Back. Unknown challenges are rejected by `parseSignInResult`.
- "Forgot password?" appears only when config `passwordReset` is true; reset is email -> code + new password -> sign-in with a success notice.
- Signed-in users change their password from the top bar (`ChangePasswordDialog`, `POST /v1/auth/password/change`); forgotten passwords use the reset flow above.
- Each later step focuses its heading. The Cognito challenge session stays server-side in an HttpOnly cookie; the browser keeps only the step name.

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- No fake SSO, SAML, remember-me or sign-up controls. Forgot-password only when the provider reports `passwordReset`. The help text states what is missing.
- No MFA enrolment (QR code) on this page until the backend supports `MFA_SETUP`.
- Do not recolour the logo, place it on the photo, or add a dark variant.
- Do not add a static `<link rel=preload>` for the photo: `index.html` is shared by every route (measured: no LCP gain).
- Do not bring back the 3D capability or journey images; use Lucide.
- Login images stay WebP at 2x display size with explicit `width`/`height`; originals live in `docs/design-docs/frontend/login-brand/source-originals/`.

## Verify

- Tests: `tests/unit/LoginPage.test.tsx`, `tests/unit/AppRouting.test.tsx` (redirect and return address), `npm run lighthouse` (CI runs it on `/login`: performance >= 0.9, accessibility >= 0.95, LCP <= 2.5 s).
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
