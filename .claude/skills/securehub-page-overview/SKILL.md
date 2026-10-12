---
name: securehub-page-overview
description: Use when changing the SecureHub project Overview (the default project page): KPI cards, coverage limitations, attention items, next actions, recurring rules, risk by source, or the Insights data shown there.
---

# SecureHub Project Overview page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/projects/:projectId/overview` (also the target of `/`, and of `/projects/:id/views/insights` and `/views/reports`, which redirect here).
- `frontend/web/src/features/projects/ProjectWorkspace.tsx (tab `Overview`)`
- `frontend/web/src/types/domain.ts` (`InsightMetrics`, the shape of the `insights` resource)

## Data

Resources (`resourcesFor('Project','Overview')`): `dashboard`, `repos`, `scans`, `findings`, `members`, `insights`, plus shell `notifications`. Live polling (`liveResourcesFor`): `dashboard` and `findings`; `scans` polls through `useScans`. 1.5 s while a scan is queued or running, else 5 s backing off to 10 s and 30 s while unchanged.

## Roles

Read-only summary for every role. Actions link to Scans or Findings, where role checks apply.

## Layout and states

- Heading is the project name, support line `Summary and recent scan activity.`
- Card titles are `<h2 className="card-heading">` (h2 in the outline, h3 size).
- KPI cards link to the review queue, high-severity findings, running and failed scans.

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- Do not add Overview-only API calls without adding them to `PROJECT_TAB_RESOURCES.Overview`.
- Do not poll anything else on this page; use the shared backoff.
- Do not invent statistics or compliance badges; show only API data and the stated limitations.

## Verify

- Tests: `tests/unit/ProjectWorkspace.test.tsx`, `tests/unit/projectData.test.ts`.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
