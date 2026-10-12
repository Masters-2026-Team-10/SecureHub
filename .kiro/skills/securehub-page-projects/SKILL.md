---
name: securehub-page-projects
description: Use when changing the SecureHub Projects page: the project list, creating a project, choosing a project, or the no-projects state.
---

# SecureHub Projects page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/projects` (also `/projects?notice=no-projects` and `?notice=select-project`).
- `frontend/web/src/features/projects/ProjectsPage.tsx`
- `frontend/web/src/features/projects/projectList.ts`
- `frontend/web/src/api/endpoints/projects.ts`

## Data

The project list is loaded by the shell (`projectsApi.list`) for every signed-in page, not by this page. Creating calls `projectsApi.create`, then the shell remembers the project. No page resources in `projectData.ts`.

## Roles

Any signed-in user sees projects they are a member of; creation is allowed by the API per account. Never show projects the API did not return.

## Layout and states

- Heading `Projects`, support line `Applications and services your team is authorized to scan.`
- Empty state: `No projects assigned. Use the add button above to create one.`
- Choosing a project navigates to its Overview and stores the id in `localStorage` key `project` (an id only, never data).

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- Do not fetch project details for every project in the list (the list is already loaded once).
- Do not add a second project switcher; the top bar switch is the shared control.

## Verify

- Tests: `tests/unit/ProjectsPage.test.tsx`, `tests/unit/AppRouting.test.tsx`.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
