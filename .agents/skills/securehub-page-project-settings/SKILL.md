---
name: securehub-page-project-settings
description: Use when changing the SecureHub project Settings page: people and project membership, invitations, role changes, notification preferences, or Telegram linking.
---

# SecureHub Project Settings page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/projects/:projectId/settings` (optional `?section=notifications`).
- `frontend/web/src/features/settings/SettingsPage.tsx`
- `frontend/web/src/features/settings/peopleDirectory.ts`
- `frontend/web/src/api/endpoints/projects.ts`

## Data

Resources: `telegram` plus shell `notifications`. The page loads people itself (`projectsApi.members` per visible project, `invite`, `updateMember`). Writes: `PUT .../notification-preferences`, `POST`/`DELETE .../telegram`, then `reload()`.

## Roles

Only `OWNER` sees and uses membership and invitation controls (`project.role === "OWNER"`); the API enforces it. Everyone manages their own notification preferences.

## Layout and states

- Heading `Settings`, support line `People you can see, and your notification preferences.`
- Loading state `Loading visible people…`; partial failures are listed (`Could not load members for: …`), not hidden.

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- Never ask for or display Telegram bot tokens or other secrets; linking returns a URL only.
- Do not show people outside projects the caller can open.

## Verify

- Tests: `tests/unit/SettingsPage.test.tsx`, `peopleDirectory.test.ts`.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
