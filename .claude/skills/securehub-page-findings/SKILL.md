---
name: securehub-page-findings
description: Use when changing the SecureHub Findings page: the findings list, filters and sort, finding detail and review state, export, AI advisory analysis, or large-list performance.
---

# SecureHub Findings page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/projects/:projectId/findings` with optional `?scan=<id>` and `?finding=<id>`.
- `frontend/web/src/features/findings/FindingsPage.tsx`
- `frontend/web/src/features/findings/FindingList.tsx`
- `frontend/web/src/features/findings/FindingDetail.tsx`
- `frontend/web/src/features/findings/SecurityIdentifiers.tsx`
- `frontend/web/src/features/findings/exportFindings.ts`
- `frontend/web/src/features/findings/findingScope.ts`
- `frontend/web/src/api/endpoints/findings.ts`
- `frontend/web/src/api/limits.ts`

## Data

Resources: `findings` (at most `FINDINGS_LIMIT` = 100 per request), `scans`, `members`. Live polling: `findings` with the shared backoff. Detail: `PATCH /v1/projects/:id/findings/:id` (review state, assignee); AI analysis `POST .../analysis` (advisory only).

## Roles

`canReview = role !== "VIEWER"`: Viewers cannot change review state or assignee. AI output never closes a finding or changes state.

## Layout and states

- Heading `Findings`; filters (search, scan type, severity, review state, sort) apply to the loaded list, as the page states.
- Detail panel placeholder: `Select a finding` / `Open a row to inspect scanner evidence and review state.`
- Evidence and rule IDs use the code font (`pre`, `.mono-heading`).

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- Keep filtering in memory and cheap: `npm run test:perf` mocks 2,000 findings and requires the worst interaction <= 200 ms (56 ms measured). Use `useDeferredValue` or windowed rows if that budget is ever exceeded.
- Do not label AI output as a decision; it is advisory and cites evidence.
- Do not poll the full list faster than the shared backoff.

## Verify

- Tests: `tests/unit/FindingsPage.test.tsx`, `findingScope.test.ts`, `SecurityIdentifiers.test.tsx`; the 2,000-finding check in `tests/e2e/performance.spec.ts`.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
