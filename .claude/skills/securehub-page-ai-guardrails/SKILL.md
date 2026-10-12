---
name: securehub-page-ai-guardrails
description: Use when changing the SecureHub AI Guardrails page: the read-only guardrail summary (configured in .env), token usage, policy preview, test scenarios, AI provider inventory, or the governance audit log.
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

Resources: `aiGuardrails` and `governance`. Read-only: there are no writes. The guardrails come from `.env` (`AI_REDACT_SECRETS`, `AI_REDACT_PII`, `AI_REQUIRE_HUMAN_REVIEW`, `AI_MAX_FINDINGS`, `AI_REFERENCE_DOCUMENT_CHARS`, `AI_MIN_CONFIDENCE`, `AI_MONTHLY_TOKEN_BUDGET`).

## Roles

Every role sees the same read-only view; nobody edits guardrails in the browser.

## Layout and states

- Heading `AI guardrails`, support line `Evidence boundaries and human oversight.`
- Audit log: `Recent project actions, newest first.`
- AI inventory tab: card `AI provider` lists only the providers in `governance.aiInventory.providers`. The API returns the provider named by `AI_PROVIDER` in `.env` (plus a project override, if one exists); the row matching `aiInventory.selected` shows `In use`.

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- Do not add switches, inputs or a save action for guardrails; they are configured in `.env` only.
- Do not show token budgets or usage that the API did not return.
- Do not hard-code AI provider names or lists in the client; show and send only what the API returns.

## Verify

- Tests: `tests/unit/GuardrailsPage.test.tsx` and `npm run test:perf`; extend the unit test when behaviour changes.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
