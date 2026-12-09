# Design

## Context

`frontend/web` is a Vite 6 / React 18 SPA. `src/main.tsx` mounts `<BrowserRouter>` (unchanged). `src/routes.ts` previously used `matchRoutes()` only for string matching, and `src/App.tsx` rendered pages through a conditional ladder keyed on `view`, which depended on async state (session, project catalog, selection) being resolved before a deep link could render correctly. Direct access to `/login` and some other routes could therefore fail or redirect unexpectedly.

A framework-mode spike (archived change `2026-12-01-react-router-framework-toolchain-gate`) recorded NO-GO under the 82 KB budget. This change stays in declarative/client mode and fixes direct access by making the route table the single source of truth for both resolution and rendering.

## Goals / Non-Goals

**Goals:**

- Make direct access to every route (including `/login`) render the correct page without depending on async state having resolved first.
- Make routing simple, readable and predictable: one declarative table drives both `resolveRoute` and `useRoutes`.
- Keep the bundle within the existing 82 KB initial-JS budget (no framework runtime).
- Preserve all existing data loading, polling, search, notifications and shell behaviour.

**Non-Goals:**

- Adopting React Router framework mode or `clientLoader`/`clientAction`.
- Raising the 82 KB initial-JS budget.
- Moving page-scoped data out of `App.tsx` (see "Follow-ups").
- Changing nginx, Docker, Lighthouse, CI or skill docs.

## Decisions

- **Single route table as source of truth.** `ROUTES: readonly RouteDefinition[]` in `src/routes.ts` is consumed by both `resolveRoute(pathname, search)` (guards/redirects) and `useRoutes(ROUTES)` (rendering). One table, two uses; no drift between matching and rendering.
- **Resolution returns metadata, not components.** `resolveRoute` returns `redirectTo` (legacy redirects, auth redirects handled in `App`) plus the matched route id/chunk, so guards stay in `App.tsx` where the async state lives. Route modules are not introduced.
- **Auth gate in `App`, not in the table.** Unauthenticated non-`/login` requests redirect to `/login` with `state.from`; authenticated `/login` redirects to `/`. Keeping this in `App` avoids duplicating session logic and matches the existing behaviour.
- **Dashboard home resolution.** A bare `/` (Dashboard view) resolves to the first accessible project's path, or `/projects?notice=no-projects` when none exist. This is the one place where async project state shapes the destination.
- **Consolidated Dashboard guard.** The duplicated `if (view === "Dashboard")` blocks were merged into one block branching on `projectsStatus`; other guards remain because they encode distinct async state transitions (session, auth, legacy redirect, project selection).
- **NotFound route.** A `*` route renders `NotFoundView` so unknown paths no longer fall through to a default page.
- **Budget decision.** Framework mode stays NO-GO; the 82 KB limit is not raised. Revisit only after a real one-page migration is measured (see Follow-ups).

## Risks / Trade-offs

- `App.tsx` still owns shared shell/cross-page state (session, project catalog/selection, notifications, search, sidebar/mobile UI). This is inherent to declarative mode and is not a regression.
- Route resolution and rendering share `ROUTES`, but guards remain imperative in `App`; a future framework-mode migration would move redirects into route modules. That is the intended later step, not this change.
- Direct-access correctness depends on nginx's `try_files $uri /index.html` (unchanged, verified).

## Migration Plan

1. Add `RouteDefinition`/`ResolvedRoute` types and `ROUTES` table to `src/routes.ts`; implement `resolveRoute`.
2. Switch `App.tsx` to `useRoutes(ROUTES)`; wire auth/legacy/Dashboard/NotFound handling.
3. Update unit tests for `resolveRoute` shape and direct `/login`.
4. Run typecheck, lint, format, tests, build, budget; record results.

## Follow-ups (not in this change)

- **Page-scoped data ownership:** extract `Settings` (telegram) fetch into a page/hook-owned loader using existing `projectData` resource loaders; then move `ProjectWorkspace` resources behind a shared per-project cache/provider to avoid tab-switch refetch. Keeps shared project selection/notifications in `App`.
- **Framework-mode pilot:** convert one page (Projects — no polling) to a real framework route with `clientLoader`; measure initial JS and run Lighthouse + `test:perf`. Only then decide whether to raise the 82 KB budget, with a measured, justified ceiling and updated deployment paths/skill docs.
- **Budget policy:** consider a relative regression limit instead of a fixed KB ceiling if framework runtime bumps recur.
