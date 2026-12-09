# Proposal

## Why

Issue #44 reports that direct access to `/login` and other routes fails under the hand-rolled router: `src/main.tsx` mounts `<BrowserRouter>`, but `src/routes.ts` only uses `matchRoutes()` for string matching and `src/App.tsx` renders pages through a conditional ladder that depends on async state (session, project catalog, selection) being resolved first. A deep link can therefore render the wrong page or redirect unexpectedly.

A prior toolchain gate (`openspec/changes/archive/2026-12-01-react-router-framework-toolchain-gate/`) tested React Router framework mode (`ssr: false`) and recorded **NO-GO** under the 82 KB initial-JS budget (baseline 82,817 bytes → 91,542 bytes, +8,725 bytes, 8,574 bytes over). Raising the budget to accommodate the framework runtime was considered and rejected for now: the gate measured a toolchain-only catchall (not a real migration), the perf gates (Lighthouse, `test:perf`) were never run, and the stated problem is solvable without framework mode.

This change therefore adopts **declarative mode** (`BrowserRouter` + `useRoutes`) with a single route table as the source of truth, keeping the bundle within budget and preserving all existing data/polling/shell behaviour.

## What Changes

- `frontend/web/src/routes.ts`: replace the ad-hoc string matching with a declarative route table (`ROUTES: readonly RouteDefinition[]`) plus a `resolveRoute(pathname, search)` helper returning `redirectTo` metadata; include `Login` and a `*` `NotFound` route; keep existing path helpers (`projectPath`, `pagePath`, `activeDestination`, `legacyPathRedirect`).
- `frontend/web/src/App.tsx`: render through `useRoutes` driven by `ROUTES`; resolve the active route via `resolveRoute`; preload the lazy chunk by `route.chunk`; add an auth gate (unauthenticated non-`/login` → `/login` with `state.from`); redirect authenticated `/login` → `/`; handle legacy `redirectTo`; resolve a Dashboard home to the first accessible project or `/projects?notice=no-projects`; add a `NotFoundView`; consolidate the duplicated Dashboard guards into one block branching on `projectsStatus`.
- `frontend/web/tests/unit/routes.test.ts` and `frontend/web/tests/unit/AppRouting.test.tsx`: update for the new `resolveRoute` shape and add direct-`/login` coverage.

No page, loader, redirect-target, polling, search, notification or sidebar behaviour changes. No deployment-path, budget-script, Lighthouse or skill-doc changes (those remain tied to a future framework-mode decision).

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- None. Frontend routing change; no backend spec-level behaviour changes.

This change sets `skip_specs: true` in `.openspec.yaml`.

## Impact

- `frontend/web/src/routes.ts`, `frontend/web/src/App.tsx`.
- `frontend/web/tests/unit/routes.test.ts`, `frontend/web/tests/unit/AppRouting.test.tsx`.
- Bundle budget unchanged: initial JS 81.1 KB (limit 82 KB) after this change; CSS 11.0 KB (limit 12 KB); largest page chunk 23.7 KB (limit 25 KB).
- Depends on the archived toolchain gate for the framework-mode NO-GO decision; does not itself adopt framework mode.

## Out of Scope

- React Router framework mode, `clientLoader`/`clientAction`, per-route data ownership (deferred; see "Next Steps" in design.md).
- Raising the 82 KB initial-JS budget.
- Moving page-scoped data out of `App.tsx` (offered as a follow-up; not implemented here).
