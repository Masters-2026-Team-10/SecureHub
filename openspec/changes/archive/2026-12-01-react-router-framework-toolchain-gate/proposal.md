# Proposal

## Why

Issue #44 proposes replacing `frontend/web`'s hand-rolled router with React Router framework mode (`ssr: false`). The full migration touches session state, project data, redirects, tests, bundle budgets, Docker/CI paths and skill docs, and its acceptance criteria depend on initial-JS headroom that is already uncertain: the budget script's 76.8 KB baseline predates the organization sign-in addition that raised the limit to 82 KB. This change is a disposable, toolchain-only gate to find out whether the framework runtime fits and boots before any of that migration work is planned.

## What Changes

- Add `@react-router/dev` and `@react-router/node` pinned to `7.18.7`, and bump `react-router` from `7.18.4` to `7.18.7` in `package.json` and `package-lock.json` (`@react-router/dev@7.18.7` peers `react-router ^7.18.7`).
- Add `react-router.config.ts` with `appDirectory: "src"` and `ssr: false`, and register the React Router Vite plugin.
- Add `src/root.tsx` (the current `index.html` markup plus `Outlet`, `Scripts`, `Meta` and `Links`) and `src/entry.client.tsx` (`hydrateRoot` with `HydratedRouter`); remove `index.html`; switch `dev` to `react-router dev`; ignore `.react-router/`.
- Turn `src/routes.ts` into a framework route table with one catchall route that renders the existing `App` unchanged. No page is converted to a route module.
- Record the current initial-JS gzip baseline before the toolchain change, then measure `build/client` after it using the same gzip method as `scripts/check-bundle-budget.mjs`.
- Run boot, build, test, typecheck, lint and format checks; record whether the Vitest preamble failure occurs; write a short go/no-go note with the evidence.
- No page, loader, redirect, polling, deployment-path or skill-doc changes, and no user-visible behaviour change. Implementation happens in a disposable worktree; this change is not intended to ship production code.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- None. This is a tooling spike with no spec-level behaviour change; `.openspec.yaml` sets `skip_specs: true`.

## Impact

- `frontend/web/package.json`, `frontend/web/package-lock.json`, `frontend/web/vite.config.ts`, `frontend/web/index.html`, `frontend/web/.gitignore`, and new `react-router.config.ts`, `src/root.tsx`, `src/entry.client.tsx`.
- `frontend/web/src/routes.ts` becomes a framework route table, but the rendered `App` and all page modules stay as they are.
- CI, Docker, nginx, Lighthouse and the bundle-budget script are read only for measurement; their output-path assumptions are not changed here.
- The evidence and go/no-go note feed a follow-up change for the actual route-by-route migration.
