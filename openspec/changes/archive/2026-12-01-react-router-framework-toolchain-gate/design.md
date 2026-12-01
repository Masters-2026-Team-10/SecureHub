# Design

## Context

`frontend/web` is a Vite 6 / React 18 SPA. `src/main.tsx` mounts `<BrowserRouter>`; `src/routes.ts` uses `matchRoutes()` only for string matching, and `src/App.tsx` renders the pages through a conditional ladder. Issue #44 proposes adopting React Router framework mode with `ssr: false`. That migration would change session state, project data loading, redirects, tests, deployment paths and skill docs, and the repo's initial-JS budget has only a small, uncertain headroom (see proposal.md - Why).

Pinned package metadata was checked directly: `react-router@7.18.7` peers React >=18, `@react-router/dev@7.18.7` accepts Vite `^5.1 || ^6 || ^7 || ^8` and Node >=20, and `@react-router/node@7.18.7` peers the exact router version. The current toolchain therefore needs no Vite or Node upgrade. `@react-router/dev` already depends on `@react-router/node`, but both are declared explicitly.

## Goals / Non-Goals

**Goals:**

- Prove that the React Router Vite plugin can boot this app with `ssr: false` and still serve it as a static SPA.
- Measure the framework runtime's cost against the current initial-JS gzip baseline using the same counting method as `scripts/check-bundle-budget.mjs`.
- Confirm that the existing Vitest, TypeScript, ESLint and Prettier setup survives the plugin.
- Produce a recorded go/no-go decision with evidence for issue #44.

**Non-Goals:**

- Converting any page to a route module, adding `clientLoader`/`clientAction`, or moving state out of `App.tsx`.
- Changing redirects, polling, prefetch, search, notifications or sidebar behaviour.
- Updating Docker, nginx, Lighthouse, CI, the committed budget script or skill documents for `build/client`; those belong to the migration change.
- Shipping this toolchain state to the main branch. The gate runs in a disposable worktree.

## Decisions

- **Catchall route renders the existing `App` unchanged.** A single `route("*?", ...)` module imports `App`, mirroring the framework adoption guide's incremental step. This isolates the framework runtime's bundle cost from state-ownership work: a budget or boot failure has one possible cause. Converting the Projects page in the same slice would mix two failure domains; that alternative was considered and rejected.
- **Keep the current source tree.** `react-router.config.ts` sets `appDirectory: "src"` so no files move. `src/root.tsx` carries the `index.html` head (charset, viewport, theme colour, icon, title) plus `Outlet`, `Meta`, `Links`, `ScrollRestoration` and `Scripts`. `src/entry.client.tsx` uses `hydrateRoot` with `HydratedRouter` and keeps browser-only start-up work (theme cleanup, `scheduleTelemetry()`). `index.html` is removed; `dev` becomes `react-router dev`; `.react-router/` is ignored.
- **Pin 7.18.7 across router packages.** Bump `react-router` to 7.18.7 because `@react-router/dev@7.18.7` peers `^7.18.7`. The newer online prerequisites (Node 22.22+, Vite 7+) apply to later releases and would add unrelated upgrade scope.
- **Register the plugin alongside `@vitejs/plugin-react`.** Try `plugins: [react(), reactRouter()]` with the existing `defineConfig` from `vitest/config` first. If Vitest reports a missing preamble, isolate tests in a separate Vitest config that merges the build config without the router plugin, rather than weakening the build config or changing app code. **Apply outcome (approved deviation):** this combination boots Vite but the browser throws `Identifier 'RefreshRuntime' has already been declared` and renders nothing, because `@react-router/dev` already injects React Refresh. `vite.config.ts` now registers only `reactRouter()`; see `evidence.md`.
- **Measure with a one-off reader, not a committed script change.** Capture the current baseline by building the unchanged app and summing the gzip sizes of the entry script and modulepreloaded JS found in `dist/index.html`, exactly as the budget script does. After the toolchain change, apply the same reader to `build/client/index.html`. The committed budget script stays pointed at `dist` until the migration change updates output paths.
- **Gate criteria are binary and recorded.** Pass if: `/login` and a protected deep link boot and hydrate; `npm run build` emits `build/client/index.html` and no server build; `npm test`, `npm run typecheck`, `npm run lint` and `npm run format:check` pass; measured initial JS stays within the 82 KB budget and the delta from baseline is written down. Any failure is recorded with its evidence in issue #44 and the task notes, and the follow-up change decides whether to justify a budget bump or remain in declarative mode.

## Risks / Trade-offs

- The framework runtime may not fit the initial-JS budget → measure the baseline before touching dependencies, report the exact byte delta, and stop rather than silently raising a limit.
- The Vite plugin may break Vitest (preamble error) → test the plugin in place first; fall back to a separate Vitest config without the plugin.
- `ssr: false` still pre-renders the root at build time → keep browser-only work in `entry.client.tsx` and audit modules reachable from `root.tsx` for import-time `window`, `document` or storage access. Modules behind the catchall route are not pre-rendered, so `App.tsx`'s render-time `localStorage` use does not block the gate.
- SPA build output moves from `dist/` to `build/client/` → expected and intentional; Docker, Lighthouse and the budget script are intentionally not updated in this slice, so `npm run budget` and `npm run lighthouse` are not valid gate commands until the migration change.
- No server build is generated with `ssr: false` → verify the emitted directory rather than assuming the framework default.

## Migration Plan

1. Work in a disposable worktree; leave unrelated changes in the main worktree untouched.
2. Build and record the current baseline initial-JS gzip bytes.
3. Apply the toolchain-only changes listed in proposal.md.
4. Boot-check `/login` and a protected deep link, then run build, test, typecheck, lint and format checks; apply the Vitest fallback if needed.
5. Measure `build/client`, compare against the baseline and the 82 KB limit, and record the go/no-go evidence.
6. Discard the worktree. No deployment, rollback or production migration is performed by this change.
