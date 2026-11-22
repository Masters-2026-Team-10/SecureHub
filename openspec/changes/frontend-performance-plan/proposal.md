# Proposal

## Why

SecureHub's frontend (`frontend/web`) ships slow on Slow 3G (6–7.5 s to usable), has high CLS (up to 0.179), uncompressed and uncacheable assets, a monolithic JavaScript bundle, oversized PNG/JPG images, recolored brand logos, theme switching that conflicts with the logo, unused code, and no performance checks in CI. These degrade user experience and fail the project's performance and brand goals.

## What Changes

- Phase 1: One light theme matching the logo (navy `#1f2d5c` + cobalt `#2563eb`); remove theme switching; fix logo colors on dark surfaces.
- Phase 2: Serve the frontend properly — gzip compression and immutable cache headers on static assets via `nginx.conf`.
- Phase 3: Load only the data each page needs — per-page loaders, idle prefetch, backoff polling.
- Phase 4: Fix layout shifts — fixed top bar height, stable AI Assistant layout, reserved page placeholders.
- Phase 5: Load page code on demand — lazy routes, vendor chunk, stale-tab recovery.
- Phase 6: Convert images to WebP at display size; delete unused images.
- Phase 7: Remove unused code and exports.
- Phase 7b: Replace text-character icons with Lucide icons.
- Phase 8: Optimize fonts — Inter preload decision, metric-matched fallback, code font loaded only where needed.
- Phase 9: Keep it fixed in CI — bundle budgets, Lighthouse CI, performance e2e spec.
- Phase 10: Frontend skills for every page and every AI tool.

## Capabilities

### New Capabilities

- None. This is a frontend-only performance and brand change; no backend API or system behavior changes.

### Modified Capabilities

- None. Frontend changes do not affect OpenSpec backend capabilities.

## Impact

- `frontend/web/src/` — theme, logo, components, pages, hooks, styles, lazy routes
- `frontend/web/nginx.conf` — compression and caching
- `frontend/web/tests/` — unit, acceptance, performance e2e tests
- `frontend/web/vite.config.ts`, `scripts/check-bundle-budget.mjs`, `.github/workflows/02-frontend-build.yml`, `03-local-acceptance.yml` — CI budgets and checks
- `.apm/skills/` — frontend skills for shared and each page
