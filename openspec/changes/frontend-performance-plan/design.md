# Design

## Context

See proposal.md - Why and What Changes. Scope is `frontend/web` only, including `nginx.conf` and `Dockerfile`. Current state: slow Slow-3G load (6–7.5 s), high CLS (up to 0.179), no gzip/cache headers, monolithic 330 KB bundle, 377 KB of PNG/JPG login images, recolored logo on dark surfaces, theme switching, unused code/images, no performance CI. Tech stack: Vite 6.4.3, React, Playwright, Lighthouse 12.2.1, nginx.

## Goals / Non-Goals

**Goals:**
- One light theme matching the logo (navy `#1f2d5c` + cobalt `#2563eb`); no theme switch; logo always in its own colors on a light surface.
- Gzip + immutable cache headers on static assets via nginx.
- Per-page data loaders with backoff polling; idle prefetch.
- Fixed top bar height; stable AI Assistant layout; reserved page placeholders (CLS ≤ 0.05).
- Lazy page routes, vendor chunk, stale-tab recovery.
- WebP images at display size; delete unused images (1.7 MB hero, 544 KB brand mark).
- Remove unused code/exports; replace text-character icons with Lucide.
- Inter preload evaluated (reverted: competes with JS); metric-matched fallback font.
- CI: bundle budget, Lighthouse CI, performance e2e spec.
- Frontend skills for shared + each page, deployed via APM.

**Non-Goals:**
- Backend or infrastructure changes (HTTP/2, HTTP/3, auth/me 401, smaller polling payloads).
- Rejected logo-concept folders cleanup (awaiting team agreement).
- `components/Time.tsx` deletion (untracked, kept as ready-made helper).
- AVIF encoder (optional, adds dependency).

## Decisions

### One light theme, no theme switch
**Decision:** Delete `useTheme.ts`, theme button, `data-theme` blocks, `prefers-color-scheme` overrides; `tokens.css` uses light values only; `color-scheme: light` on `:root`.
**Rationale:** The logo is navy `#1f2d5c` + cobalt `#2563eb` and disappears on dark surfaces; one light theme guarantees correct brand colors.
**Alternative considered:** Keeping light/dark/system switching. Rejected — conflicts with logo color requirement.

### WebP for all raster images
**Decision:** Convert PNG/JPG login icons and photo to WebP at 2× display size; commit `.webp` files with no new build dependency.
**Rationale:** Universal browser support, no fallback needed, ~80–90% savings.
**Alternative considered:** AVIF for the photo. Rejected — needs extra encoder, against minimal-dependency rule.

### `lazy()` for routed pages + vendor chunk
**Decision:** `lazyPage()` wraps each console page; `react`/`react-dom`/`react-router` in a vendor chunk; chunk preload starts with session check.
**Rationale:** Reduces cold-load JS; vendor chunk is cache-stable across releases.
**Alternative considered:** One bundle. Rejected — 330 KB on every page including login.

### Stale-tab recovery on chunk load failure
**Decision:** Wrap `lazy()` imports; on chunk load failure, reload once (sessionStorage timestamp prevents looping); show error boundary if reload doesn't fix.
**Rationale:** Deploys remove old chunks; open tabs need recovery without redirect loops.

## Risks / Trade-offs

[Login bundle slightly over budget] 76 KB gzip vs 70 KB target (React DOM alone ~45 KB). → Mitigation: vendor chunk split; measure after Phase 5.

[Slow-3G ≤ 3 s target not fully met] Remaining time is network round-trips (HTML → JS → session check → page data). → Mitigation: Phase 8 fonts and Phase 3 per-page data reduce but network RTT dominates on 400 ms links.

[Inter preload regresses] A/B test showed preload slower on Slow 3G (competes with JS). → Mitigation: reverted; rely on metric-matched fallback instead.

## Migration Plan

The 10 phases in the proposal are ordered by impact relative to risk, each a PR with before/after numbers:
1. One light theme, logo, colors (theme switching removed, `tokens.css` light values, `BrandLogo` component, favicon, theme-color meta).
2. Serve frontend properly (nginx gzip + immutable cache headers).
3. Per-page data loaders (split `loadProject()`, keep data keyed by project, idle prefetch, backoff polling).
4. Fix layout shifts (fixed top bar, stable chat composer, reserved placeholders).
5. Load page code on demand (`lazyPage()`, vendor chunk, stale-tab recovery).
6. Images (WebP conversion, delete unused images).
7. Remove unused code (files and exports from P13).
7b. Icons and buttons (Lucide replacements, accessible names, target sizes).
8. Fonts (Inter fallback, code font only where needed, preload decision documented).
9. Keep it fixed in CI (bundle budget, Lighthouse CI, performance e2e spec).
10. Frontend skills (13 skills in `.apm/skills/`, `apm install`, `apm audit`, routing docs, CI validation).

Verification per phase is documented in the proposal's phase notes (test counts, Lighthouse scores, Slow-3G timings, bundle sizes).

## Open Questions

None.
