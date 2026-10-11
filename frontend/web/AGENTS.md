# SecureHub frontend instructions

For changes under `frontend/web`, first read the repository [engineering skill](../../.agents/skills/securehub-engineering-standards/SKILL.md) and its [TypeScript/React reference](../../.agents/skills/securehub-engineering-standards/references/typescript-react.md). The reference is the authoritative frontend convention; this file is the scoped discovery point.

Inspect a comparable feature and its route, API adapter, state flow, styles, and tests before editing. Reuse the existing React Router paths, API client, CSS tokens, and feature/component boundaries. Do not add a second HTTP client, route table, global store, or styling framework for a local change. Never put provider keys, session tokens, or private scanner evidence in browser storage or logs.

Before handing off, run `npm run format`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` from this directory. Verify affected routes and keyboard/mobile behaviour when practical; report checks not run or failures honestly. Keep unrelated refactors out of the change.
