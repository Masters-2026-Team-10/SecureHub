---
name: securehub-page-knowledge-base
description: Use when changing the SecureHub Knowledge Base page: project and global security references used for advisory AI analysis.
---

# SecureHub Knowledge Base page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/projects/:projectId/views/knowledge-base`.
- `frontend/web/src/features/intelligence/KnowledgeBasePage.tsx`
- `frontend/web/src/api/endpoints/projects.ts`

## Data

Resources: `documents` (project) and `globalDocuments`. Writes: `projectsApi.addDocument/removeDocument`, `addGlobalDocument/removeGlobalDocument`, then `reload()`. The server validates URLs (no private or loopback targets).

## Roles

Project references: `OWNER` or `EDITOR` (`canWriteProject`). Global references: only when the API returns `globalDocuments.canManage`. A global reference supersedes a duplicate project reference.

## Layout and states

- Heading `Knowledge base`, support line `Security references for advisory analysis.`
- Scope filter (All, Global, Project) and a table of title, scope and source.

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- Do not fetch or render reference contents in the browser; the backend fetches and hashes them.
- Do not let client checks replace server authorization.

## Verify

- Tests: `tests/unit/KnowledgeBasePage.test.tsx`.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
