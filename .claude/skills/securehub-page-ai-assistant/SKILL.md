---
name: securehub-page-ai-assistant
description: Use when changing the SecureHub AI Assistant page: conversations, the message log, the composer, finding context, or citations.
---

# SecureHub AI Assistant page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/projects/:projectId/views/ai-assistant` (its own lazy chunk).
- `frontend/web/src/features/ai/AIAssistantPage.tsx`
- `frontend/web/src/features/ai/ai.types.ts`
- `.chat*` and `.aichatlayout` rules in `src/styles/pages.css`

## Data

Resource: `findings` (for context and citations). The page loads `GET .../ai/conversations` and messages itself, and posts questions with `POST`. Responses are advisory and persisted by the backend.

## Roles

Members can ask; provider choice and limits are governed on AI Guardrails.

## Layout and states

- Heading `AI Assistant`; notice `AI can explain authorized project evidence but cannot change findings, run scans, or replace human review.`
- The message log has a fixed height (`clamp(280px, 50vh, 560px)`) and scrolls inside; under 1100 px the conversation list has a fixed 176 px height. This keeps CLS at 0.
- Messages wrap long tokens (`overflow-wrap: anywhere`) so paths and rule IDs never widen the page.

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- Do not hide or move the composer while loading; disable it instead.
- Never send secrets or unredacted evidence from the browser; prompts are built server-side.
- Do not present AI output as a decision or let it change finding state.

## Verify

- Tests: `npm run test:perf` (CLS on desktop and mobile), `tests/unit/lazyPage.test.tsx`.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
