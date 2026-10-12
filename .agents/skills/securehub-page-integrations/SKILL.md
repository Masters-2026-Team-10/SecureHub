---
name: securehub-page-integrations
description: Use when changing the SecureHub Integrations page: the GitHub, identity (Google, Microsoft), AI provider, Telegram and storage cards and their setup guidance.
---

# SecureHub Integrations page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/projects/:projectId/views/integrations`.
- `frontend/web/src/features/settings/IntegrationsPage.tsx`
- `.integration*` rules in `src/styles/pages.css`

## Data

Resource: `integrations` (`GET /v1/projects/:id/integrations`). Manage actions navigate: GitHub to Scans, Telegram to Settings notifications, others to AI Guardrails.

## Roles

Read-only status for every role; configuration is administrator-managed in `.env` and `./scripts/local_setup/securehub configure integrations`.

## Layout and states

- Card icon from `INTEGRATION_ICONS` (Lucide `GitBranch`, `KeyRound`, `Sparkles`, `Send`, `HardDrive`), `aria-hidden`.
- Status pill: `CircleCheck` + `Connected`, or `Not configured`.
- The setup command is shown in `<code>` (the only place this page loads the code font).

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- Never collect provider keys, client secrets or tokens in the UI or browser storage.
- Do not claim OAuth flows that do not exist; the info alert says external authorization is not implemented.

## Verify

- Tests: `npm run test:perf`, `tests/unit/noGlyphIcons.test.ts`; add an `IntegrationsPage` unit test when behaviour changes.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
