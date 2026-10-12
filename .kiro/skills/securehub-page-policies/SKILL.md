---
name: securehub-page-policies
description: Use when changing the SecureHub Policies page, which states the controls enforced before a target can be scanned.
---

# SecureHub Policies page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/policies` (workspace-wide, no project needed).
- `frontend/web/src/features/settings/PoliciesPage.tsx`
- `.policy*` rules in `src/styles/pages.css`

## Data

Static content; no API calls and no resources in `projectData.ts`.

## Roles

Visible to every signed-in user.

## Layout and states

- Heading `Policies`, support line `Controls enforced before a target can be scanned.`
- Each policy card: state pill (`Enforced`, `Disabled`, `Required`) and an `h3` with a `ShieldCheck` icon (`aria-hidden`).

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- Only list controls the backend really enforces; this page is a statement of fact, not marketing.
- No text-character icons (`▣`).

## Verify

- Tests: `npm run test:perf` (Policies is in the Slow 3G route list); `tests/unit/noGlyphIcons.test.ts`.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
