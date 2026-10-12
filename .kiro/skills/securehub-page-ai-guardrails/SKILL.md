---
name: securehub-page-ai-guardrails
description: Use when changing the SecureHub AI Guardrails page: hosted-AI and redaction controls, human review, token budget, policy preview, test scenarios, or the governance audit log.
---

# SecureHub AI Guardrails page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/projects/:projectId/views/ai-guardrails`.
- `frontend/web/src/features/ai/GuardrailsPage.tsx`
- `frontend/web/src/features/ai/ai.types.ts`

## Data

Resources: `aiGuardrails` and `governance`. Writes: `PUT /v1/projects/:id/ai-guardrails`, then `reload()`.

## Roles

Controls are disabled unless the API returns `settings.canManage`.

## Layout and states

- Heading `AI guardrails`, support line `Evidence boundaries and human oversight.`
- Audit log: `Recent project actions, newest first.`

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- Do not allow enabling hosted AI or disabling redaction from the client without `canManage`, and never bypass the API.
- Do not show token budgets or usage that the API did not return.

## Verify

- Tests: `npm run test:perf`; add a `GuardrailsPage` unit test when behaviour changes.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
