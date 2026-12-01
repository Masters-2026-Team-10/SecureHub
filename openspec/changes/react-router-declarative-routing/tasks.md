# Tasks

## 1. Route table and resolution

- [x] 1.1 Add `RouteView`, `RouteChunk`, `RouteId`, `RouteDefinition`, `ResolvedRoute` types to `src/routes.ts`.
- [x] 1.2 Add `ROUTES` table including `Login` and `*` `NotFound`, preserving existing path helpers.
- [x] 1.3 Implement `resolveRoute(pathname, search)` returning `redirectTo` metadata.
- [x] 1.4 Keep `legacyPathRedirect` delegating to `resolveRoute`.

## 2. App rendering

- [x] 2.1 Switch `App.tsx` to declarative `useRoutes` driven by `ROUTES`.
- [x] 2.2 Resolve active route via `resolveRoute`; preload chunk by `route.chunk`.
- [x] 2.3 Add auth gate: unauthenticated non-`/login` → `/login` with `state.from`; authenticated `/login` → `/`.
- [x] 2.4 Handle legacy `route.redirectTo`.
- [x] 2.5 Resolve Dashboard home to first accessible project or `/projects?notice=no-projects`.
- [x] 2.6 Add `NotFoundView` for the `*` route.
- [x] 2.7 Consolidate duplicated Dashboard guards into one block branching on `projectsStatus`.

## 3. Tests

- [x] 3.1 Update `tests/unit/routes.test.ts` for new `resolveRoute` shape (login/unknown resolution, uniqueness, resolvability).
- [x] 3.2 Add direct-`/login` coverage to `tests/unit/AppRouting.test.tsx`.

## 4. Verification

- [x] 4.1 `npm run typecheck` — pass.
- [x] 4.2 `npm run lint` — pass.
- [x] 4.3 `npm run format:check` — pass.
- [x] 4.4 `npm test` — 31 files / 187 tests pass.
- [x] 4.5 `npm run build` — pass.
- [x] 4.6 `npm run budget` — initial JS 81.1 KB (limit 82 KB), CSS 11.0 KB (limit 12 KB), largest page chunk 23.7 KB (limit 25 KB); within budget.

## 5. Decision record

- [x] 5.1 Record NO-GO on framework mode from archived toolchain gate (82,817 → 91,542 bytes, +8,725).
- [x] 5.2 Record decision not to raise the 82 KB budget; revisit only after a measured one-page framework pilot.
