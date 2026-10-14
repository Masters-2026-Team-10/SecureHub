# Frontend brand and performance plan

> Status: **Draft plan, nothing applied.** Audited 2026-10-12 on branch `Frontend_Enhancement_1`.
> Scope: **frontend only.** That is `frontend/web`, including its `nginx.conf` and `Dockerfile`.

## Team feedback items

| Feedback item | Status today |
|---|---|
| Test site with slow connection | **Not met.** Project pages take about 6 s to become usable on Slow 3G. |
| Compress images | **Not done** |
| Lazy load below the fold | **Not done.** No images sit below the fold; the gap is page code and data that load eagerly. |
| Cache static files | **Not done** in production |
| Run Lighthouse check | **Done in this audit.** Not yet in CI. |
| Fix Lighthouse performance problems | **Not done.** Console pages score 84–92 on mobile. |
| Fix layout shifts | **Not done.** CLS is about 0.17 on mobile project pages. |
| Convert to modern formats | **Not done.** Every image is PNG or JPG. |
| Reduce interaction delays | **Met with today's data** (≤ 56 ms). Untested with large projects. |
| Reduce JavaScript | **Not done** |
| Remove unused code | **Not done** |
| Stop loading unused scripts | **Partly.** There are no third-party scripts, but every page's code and data loads on every route. |
| Optimise fonts | **Mostly done.** A preload is missing. |
| Improve LCP | **Not met on mobile.** 3.0–3.2 s on console pages. |

The team also asked:

| Requirement | Status today |
|---|---|
| **Use the SH shield logo with its colours unchanged** | **Not met.** On the login page and in the dark theme, the app recolours the logo (ice `#d6e1ff` + `#3e63dd`). The favicon also switches colours. |
| **Colour scheme matches the logo** | **Partly.** Cobalt `#2563eb` is already the accent. Several other blues and the browser theme colour are off-palette. |
| **One theme only, with no light/dark/system switch** | **Not met.** The sidebar has a "Theme: system / light / dark" button (`useTheme.ts`). `tokens.css` defines 49 `light-dark()` pairs plus `prefers-color-scheme` and `data-theme` overrides. The login page is pinned dark. |
| **Frontend skills: one per page plus one shared, for Claude, Codex, Cursor, OpenCode and Kiro** | **Not met.** There are only two local skills (`securehub-engineering-standards`, `securehub-visual-design`) and no per-page skills. `securehub-visual-design` was copied into the tool folders by hand: `apm audit` lists its 6 deployed files as "unrecorded", so APM does not track them. |

## How this was measured

| Check | Method |
|---|---|
| Build sizes | `npm run build` (Vite 6.4.3) on the current working tree |
| Production headers | `curl -I` against the running `securehub-web-1` nginx container (`:8080`, built 2026-10-07) |
| Lighthouse 12.2.1 | Against `vite preview` of the current build, with the real backend behind it. Covers the login page, plus signed-in pages using the demo owner session. Mobile preset: simulated slow 4G, 4× CPU. |
| Every console route (12) | Playwright with in-page observers for LCP, CLS, long tasks and interactions. Run unthrottled and on **Slow 3G** (400 ms RTT, 400 kbit/s, 4× CPU). |
| Interactions | Filter typing, select changes, opening rows and navigating, on Findings, Scans and Dashboard at 4× CPU |
| Modern formats | Each image re-encoded to WebP in Chrome at its planned display size (2× for retina) |
| Colours | Pixel count of the supplied logo, plus a scan of every colour in `src/styles/*.css` and `index.html` |
| Unused code | `tsc --noUnusedLocals --noUnusedParameters`, plus an import/export cross-reference |

## Problems found, and the feedback each one answers

| # | Problem | Evidence | Feedback item(s) |
|---|---|---|---|
| P1 | **The logo is recoloured on dark surfaces** | `tokens.css` sets `--brand-ink: light-dark(#1f2d5c, #d6e1ff)` and `--brand-shield: light-dark(#2563eb, #3e63dd)`. The login page is pinned dark, so it shows the ice/blue version. The dark theme does the same. `favicon.svg` switches colours under `prefers-color-scheme: dark`. | Use the logo with its colours unchanged |
| P2 | **Only the shield is used; the "SecureHub" wordmark from the logo is not** | The login page and sidebar show the shield next to live Inter text ("SecureHub", white gradient on login). The supplied lockup's own wordmark (navy `#1f2d5c`) never appears. | Use the logo with its colours unchanged |
| P3 | **Off-palette colours** | See the next table. | Colour scheme matches the logo |
| P3a | **Users can switch themes, and the login page is dark** | The sidebar theme button cycles system → light → dark and stores the choice in `localStorage`. The app follows the OS dark mode. `.login` is pinned `color-scheme: dark` (`shell.css:577`). On any dark surface the navy half of the logo sits at about 1.3:1 contrast and disappears. | One theme only; Use the logo with its colours unchanged; Colour scheme matches the logo |
| P4 | **No compression on the production server** | `assets/index-*.js` is served at **291 KB with no `Content-Encoding`** (about 95 KB with gzip). API JSON through the same nginx is also uncompressed, which Lighthouse flags at 16–18 KiB per page. | Cache static files; Improve LCP; Test site with slow connection |
| P5 | **No caching on the production server** | No `Cache-Control` on hashed `/assets/*` or on `index.html`, so every visit re-downloads the bundle. | Cache static files |
| P6 | **Every page loads every project dataset first** | `App.tsx` `loadProject()` fires 16 project API calls plus 1 global call after `auth/me` → `projects`. That is about 22 requests and 248 KB on every route, including pages that need 2–3 of them. With 6 HTTP/1.1 connections, they queue in 3 waves. Slow 3G: **6.0–6.2 s** to usable (AI Assistant 7.5 s), against about 3.7 s for Projects and Policies, which skip it. | Test site with slow connection; Lazy load below the fold; Stop loading unused scripts; Improve LCP |
| P7 | **Background polling on every page** | `findings`, `notifications`, `dashboard` and `scans` are re-fetched every 5 s on every page, and every 1.5 s while a scan is active (70 API calls in 8 s observed). Each poll re-downloads the full findings list (13.5 KB here). | Test site with slow connection; Reduce interaction delays |
| P8 | **Layout shift in the top bar (mobile)** | `.topcontext` (`TopBar.tsx`) grows from 20 px to 40 px when the project name arrives, pushing `.search` and `<main>` down 52 px. **CLS 0.17–0.18** on every project page. | Fix layout shifts; Fix Lighthouse performance problems |
| P9 | **Layout shift on AI Assistant** | `.chatcomposer` and `.chatcontext` jump when `loading` ends in `AIAssistantPage.tsx`. CLS 0.165 on mobile, 0.04 on desktop. | Fix layout shifts; Fix Lighthouse performance problems |
| P10 | **One JavaScript bundle for every page** | 330 KB (103 KB gzip). Only `AIAssistantPage` is lazy. Lighthouse marks 50–56 KiB of it unused on every page, including login. | Reduce JavaScript; Stop loading unused scripts; Lazy load below the fold; Fix Lighthouse performance problems |
| P11 | **Images too large and in old formats** | See "Convert to modern formats" below. The six login icons are stored at 192–256 px but shown at 44–48 px. Every file is PNG or JPG. | Compress images; Convert to modern formats; Improve LCP |
| P12 | **Unused files shipped** | `public/securehub-security-hero.png` (**1.7 MB**) is copied into every build and image. `src/assets/brand-mark-3d.png` (544 KB) is the old logo, now unreferenced. | Remove unused code; Compress images |
| P13 | **Unused source code** | Unimported files: `api/endpoints/intelligence.ts`, `components/Button.tsx`, `components/DataTable.tsx`, `components/Time.tsx`, `hooks/useDocumentVisibility.ts`, `hooks/useProject.ts`, `types/api.ts`, `types/common.ts`, `features/findings/finding.types.ts`, `features/projects/project.types.ts`. Unused exports: `statusLabel`, `StatusIcon`, `AllScans`, `withSearch`, `AiGuardrails`, `RepositoryOption`, `AiSettings`. Verify each before deleting. | Remove unused code; Reduce JavaScript |
| P14 | **Main font not preloaded** | Inter is self-hosted woff2, Latin subset, `font-display: swap` (good), but has no `preload`. | Optimise fonts; Improve LCP |
| P15 | **Mobile LCP over target on console pages** | 3.0–3.2 s on Overview, Findings, Scans and AI Assistant (target ≤ 2.5 s). Login is 2.1 s. The causes are P4, P6 and P10. | Improve LCP; Fix Lighthouse performance problems |
| P16 | **No performance checks in CI** | Lighthouse and slow-network runs were done by hand in this audit only. | Run Lighthouse check; Test site with slow connection |
| P17 | **Interaction delay untested at scale** | ≤ 56 ms today, but the demo project has 11 scans. Findings filtering of a large list is the likely hotspot. | Reduce interaction delays |

### Colour audit (P3)

The logo defines exactly two brand colours. **Navy `#1f2d5c`** is 72% of the logo's pixels and **cobalt `#2563eb`** is 28%. Cobalt `#2563eb` is step 600 of a standard blue scale. The app already uses steps 100 (`#dbeafe`), 500 (`#3b82f6`) and 700 (`#1d4ed8`) of that same scale, so aligning on it is a small change.

| Where | Today | Plan |
|---|---|---|
| `--brand-ink` / `--brand-shield` | `light-dark(#1f2d5c, #d6e1ff)` / `light-dark(#2563eb, #3e63dd)` | **Removed.** The logo is a static SVG in `#1f2d5c` / `#2563eb`. |
| `--accent` | `#2563eb` | Keep (matches the logo) |
| `--accent-hover` | `#1d4ed8` | Keep (cobalt 700) |
| `--accent-strong` | `light-dark(#1f2d5c, #d6e1ff)` | `#1f2d5c` (brand navy). Also used for headings and the active nav item. |
| `--focus` | `light-dark(#3e63dd, #9eb1ff)` | `#2563eb` (cobalt 600) |
| `--accent-text`, `--accent-soft`, `--accent-soft-hover`, `--accent-border` | Separate indigo-leaning set (`#3a5bc7`, `#edf2fe`, `#e1e9ff`, `#abbdf9`, and dark `#9eb1ff`, `#182449`, `#1d2e62`, `#3a4f97`) | Re-derive from the cobalt scale: text 700 `#1d4ed8`, soft 50 `#eff6ff`, soft-hover 100 `#dbeafe`, border 200 `#bfdbfe` |
| Focus rings in `base.css:267`, `shell.css:867` | `rgb(59 130 246 / 0.6)` (cobalt 500) | `var(--focus)` |
| Login button hover in `shell.css:899–900` | `#1d4ed8` hard-coded | `var(--accent-hover)` |
| Login glow in `shell.css:785` | `rgb(158 177 255 / 0.55)` | Cobalt 300 `#93c5fd` |
| Login wordmark gradient in `shell.css:638, 677` | `#ffffff → #dbeafe` | Replaced by the logo's own wordmark (P2) |
| All other `light-dark()` pairs (surfaces, text, borders, status colours) | 49 pairs with a dark value each | Keep only the light value. Delete the dark values. |
| Dark-theme surfaces | Neutral slate (`#121826`, `#1e293b`, `#152033`) | **Deleted** with the dark theme |
| Login form panel | Dark slate, `color-scheme: dark` | White surface (`--surface`), navy headings, cobalt button |
| Login photo panel | Photo with a dark slate overlay | Photo with a **brand navy `#1f2d5c`** overlay. White slogan text only; no logo on the photo. |
| Browser `theme-color` in `index.html` | `#0b223f` | `#1f2d5c` |
| `--sev-low`, `--info-*` | `#0d74ce` / `#70b8ff` | **Keep.** These are status colours, not brand colours, and must stay distinct from cobalt. |

## Convert to modern formats

No conversion has been done yet. Every image is still PNG or JPG. Measured WebP results, re-encoded in Chrome at the planned size:

| File | Today | Planned size | WebP | Saving |
|---|---|---|---|---|
| `login-story.jpg` | 214 KB, 864×1152 | 864×1152 | **48 KB** | −78% |
| `icon-dast.png` | 45 KB, 256 px | 96 px | 3.7 KB | −92% |
| `icon-findings.png` | 38 KB, 256 px | 96 px | 3.4 KB | −91% |
| `icon-sast.png` | 26 KB, 256 px | 96 px | 2.5 KB | −90% |
| `node-overview.png` | 19 KB, 192 px | 88 px | 2.4 KB | −87% |
| `node-findings.png` | 18 KB, 192 px | 88 px | 2.0 KB | −89% |
| `node-scans.png` | 17 KB, 192 px | 88 px | 2.0 KB | −88% |
| **Total on the login page** | **377 KB** | | **≈ 64 KB** | **−83%** |
| `securehub-security-hero.png` | 1.7 MB, unused | n/a | **Delete** | −1.7 MB per image |
| `brand-mark-3d.png` | 544 KB, unused | n/a | **Delete** | n/a |
| SH shield logo | Inline SVG (vector) | n/a | **Already a modern vector format. No change.** | n/a |

- **Format choice: WebP.** All current browsers support it, and it needs no fallback. AVIF could save about 20–30% more on the photo only. It needs an extra encoder (`avifenc`/`sharp`), which this repository's minimal-dependency rule argues against. Treat AVIF for the photo as optional.
- **Pipeline:** commit the encoded `.webp` files. No new build dependency.

## Plan

Each phase is one PR with before/after numbers from the same scripts. Phases are ordered by impact relative to risk.

### Phase 1 — One light theme, the logo and its colours

> **Status: done (2026-10-12).** Typecheck, lint, 78/78 unit tests and the build pass. Verified under OS dark mode: `color-scheme` resolves to `light`, no theme button, solid logo pixels are only `#1f2d5c` and `#2563eb`, and the favicon has no dark-mode rule. Skill copies were synced by hand for now; Phase 10 moves them under APM tracking.

*Addresses: Use the logo with its colours unchanged; Colour scheme matches the logo; One theme only; Fix layout shifts (fixed logo box).*

**How the logo appears on dark surfaces:** it doesn't. The app gets one light theme and no dark surfaces behind the logo, so the logo is always shown on white or near-white in its own colours.

| Place | Background behind the logo | Logo shown |
|---|---|---|
| Login form panel (desktop and mobile) | White `--surface` | Full lockup |
| Login photo panel | None. The logo moves off the photo. | n/a |
| Sidebar, expanded | White `--surface` | Full lockup |
| Sidebar, collapsed | White `--surface` | Shield only |
| Browser tab (favicon) | White rounded square inside the icon, so it reads on dark browser tabs | Shield only |
| Apple touch icon | White | Shield only |

1. **Remove theme switching.**
   - Delete `src/hooks/useTheme.ts`, the `applyStoredTheme()` call in `main.tsx`, and the theme button and its `system/light/dark` labels in `Sidebar.tsx`.
   - On start-up, remove the old `theme` key from `localStorage` once, so nobody is left with a stale `data-theme="dark"`.
2. **One theme in CSS.**
   - `tokens.css`: set `:root { color-scheme: light; }`. Replace each of the 49 `light-dark(a, b)` values with `a`.
   - Delete the `:root[data-theme="light"]`, `:root[data-theme="dark"]` and `@media (prefers-color-scheme: dark)` blocks.
   - `base.css` and `shell.css`: remove the remaining `light-dark()` uses. Change `.login { color-scheme: dark }` (`shell.css:577`) to light.
   - Because `color-scheme: light` is explicit, native controls (inputs, selects, scrollbars) stay light even when the OS is in dark mode.
3. **Colours from the logo.** Apply the colour-audit table:
   - brand navy `#1f2d5c` for headings, the active navigation item and the login photo overlay;
   - cobalt `#2563eb` for primary actions, links and focus;
   - the cobalt scale (50–700) for soft fills, borders and hover;
   - neutral greys for body text and surfaces.

   Status colours (critical, high, medium, low, info) stay distinct.
4. **Browser theme colour:** `<meta name="theme-color" content="#1f2d5c">` (currently `#0b223f`).
5. **One logo, fixed colours.**
   - Add `securehub-lockup-light.svg` (shield + "SecureHub" wordmark) and `securehub-mark-light.svg` to `src/assets/brand/`, byte-for-byte from `docs/design-docs/frontend/brand-logo-sh/`.
   - Replace `BrandMark` with a `BrandLogo` component that renders `<img>` with explicit `width` and `height` (so it causes no layout shift) and `alt="SecureHub"`. Variants: `lockup` and `mark`.
   - Delete `brandMarkPaths.ts` and the `--brand-ink` / `--brand-shield` tokens. Remove the separate "SecureHub" text spans and the white-gradient wordmark CSS (`.login-wordmark`, `.brandname`), because the lockup carries the wordmark.
6. **Login layout.**
   - Move the lockup from the photo panel to the top of the white form panel.
   - Keep the photo panel on desktop, with a `#1f2d5c` overlay and the white slogan "Unified Hub For Modern Security". Mobile already hides the photo.
   - Re-check the white text on the photo for ≥ 4.5:1 contrast.
7. **Favicon:** replace `favicon.svg` with the shield on a white rounded square, with no `prefers-color-scheme` rule. Add a 180 px `apple-touch-icon.png` (shield on white) from `securehub-mark-light-…png`.
8. **Contrast check** on every changed pair (≥ 4.5:1 for text, ≥ 3:1 for UI):

   | Pair | Contrast |
   |---|---|
   | Cobalt `#2563eb` on white | 5.2:1 |
   | Navy `#1f2d5c` on white | about 13:1 |
   | White on `#2563eb` (buttons) | 5.2:1 |

9. **Docs:**
   - Update `.apm/skills/securehub-visual-design/` and its three deployed copies:
     - "one light theme; no theme switch";
     - "logo always `#1f2d5c` + `#2563eb` on a light surface";
     - remove "Login is pinned `color-scheme: dark`".
   - Update `brand-logo-sh/README.md` to drop the `dark` variant from use, and update the theme notes in `frontend/web/AGENTS.md` if any.
10. **Verify:**
    - Screenshot login (desktop and mobile), the expanded and collapsed sidebar, and two console pages.
    - Run each with the OS set to **dark mode** and confirm nothing changes.
    - Sample the logo pixels in each screenshot and expect only `#1f2d5c` and `#2563eb`.
    - Confirm the theme button is gone and `document.documentElement.dataset.theme` is never set.

### Phase 2 — Serve the frontend properly (`frontend/web/nginx.conf`)

> **Status: done (2026-10-12).** The `web` container was rebuilt. Measured on `:8080`:
>
> | Resource | Compression | Cache-Control |
> |---|---|---|
> | JS bundle | gzip, 322,518 → 100,856 B (−69%) | `public, max-age=31536000, immutable` |
> | CSS | gzip, 45,029 → 9,586 B (−79%) | `public, max-age=31536000, immutable` |
> | Findings API JSON | gzip, 13,500 → 3,436 B (−75%) | unchanged |
> | `index.html`, SPA routes, `favicon.svg` | n/a | `no-cache` |
>
> A missing `/assets/*` file returns 404 instead of the app shell. The new delivery checks in `tests/acceptance/run.sh` pass. The suite then stops at a pre-existing check that predates this change: it expects a `token` in the login response, but the API now returns only an HttpOnly cookie. That is a backend test fix, out of frontend scope.

*Addresses: Cache static files; Improve LCP; Test site with slow connection. Fixes P4 and P5.*

7. `gzip on` (level 5–6) for `text/html`, `text/css`, `application/javascript`, `application/json` and `image/svg+xml`. Add `gzip_proxied any` so `/api/` JSON is compressed too, and `gzip_vary on`.
8. `location /assets/` → `Cache-Control: public, max-age=31536000, immutable`. Vite already content-hashes these filenames.
9. `index.html`, `favicon.svg` → `Cache-Control: no-cache`, so new releases appear immediately.
10. Keep the `/api/` proxy and `try_files` unchanged. Rebuild the `web` image.
11. **Verify** with `curl -I`: gzip and immutable on a bundle file, `no-cache` on `index.html`. Add these as assertions in `tests/acceptance`.

### Phase 3 — Load only the data each page needs

> **Status: done (2026-10-12).** `src/features/projects/projectData.ts` maps each page to the data it needs and to the data it polls. `App.tsx` loads only that data, keeps loaded data per project, and prefetches the Overview, Scans and Findings data when the browser is idle (skipped on Save-Data or 2G). The unused `ai-settings` call was dropped. Polling:
>
> | Data | When it polls | Interval |
> |---|---|---|
> | `scans` | Pages that show scans | 1.5 s while a scan is active; otherwise 5 s, backing off to 10 s and 30 s while unchanged |
> | `findings`, `dashboard` | Overview and Findings only | Same backoff |
> | `notifications` | Every page | 30 s |
>
> 10 new unit tests; 88/88 pass.
>
> Measured on Slow 3G (400 ms RTT, 4× CPU), time until a project page is usable:
>
> | Page | Before | After |
> |---|---|---|
> | Overview | 6.2 s | 5.1 s |
> | Findings | 6.1 s | 4.8 s |
> | Settings | 6.1 s | 4.2 s |
> | Integrations | 6.2 s | 4.2 s |
> | Knowledge Base | 6.1 s | 4.6 s |
> | AI Assistant | 7.6 s | 6.2 s |
>
> Idle background requests per minute went from about 48 to about 8 on Overview and 2 on Knowledge Base.
>
> **The ≤ 3 s target is not met yet.** Projects and Policies load no project data and still take 3.6 s, so the remaining time is downloading code and fonts (Phases 5, 6 and 8). Re-measure after Phase 5.
>
> Not verified live: the 1.5 s polling during an active scan, because starting a scan would run a real scanner. The interval logic is covered by unit tests.

*Addresses: Test site with slow connection; Lazy load below the fold; Stop loading unused scripts; Improve LCP; Reduce interaction delays. Fixes P6 and P7.*

12. Split `loadProject()` in `App.tsx` into per-page loaders, keeping the existing `api/endpoints/*` modules:

    | Loader | Requests |
    |---|---|
    | Shell (every page) | `auth/me`, `projects`, `notifications` |
    | Overview | `dashboard`, `scans` |
    | Findings | `findings` (+ `scans` for the scan filter) |
    | Scans | `scans`, `scan-profiles`, `scan-types`, `repositories` |
    | Settings | `members`, `integrations`, `telegram` |
    | AI pages | `ai-settings`, `ai-guardrails`, `governance` |
    | Knowledge Base | both documents calls |
    | Insights | `insights` |

13. Keep loaded data in the existing `App` state, keyed by project, so returning to a page shows cached data at once and refreshes it in the background. No global store or new data library (repository rule).
14. After the first render, prefetch the next likely page's data when the network is idle. Skip this when `navigator.connection.saveData` is set or the connection is 2G.
15. **Polling:**
    - Poll only what the visible page shows. Notifications poll everywhere at 30 s.
    - Keep 1.5 s for `scans` only while a scan is active, then back off to 5 s, 10 s and 30 s while nothing changes.
    - Stop re-downloading the full findings list on pages that don't show it.

### Phase 4 — Fix layout shifts

> **Status: done (2026-10-12).**
>
> | Area | Fix |
> |---|---|
> | Top bar (`TopBar.tsx`, `.topcontext`) | The project switch renders from the first frame, disabled and showing the current project name until the list arrives. The slot keeps `min-height: var(--control-height)`. |
> | AI Assistant | The message log has a fixed height (`clamp(280px, 50vh, 560px)`) and scrolls internally. On screens under 1100 px the conversation list above it has a fixed 176 px height. |
> | Page placeholders | No change needed; the route sweep shows none of them shift. |
>
> Mobile CLS (412 px, slow 4G, 4× CPU):
>
> | Page | Before | After |
> |---|---|---|
> | Overview | 0.179 | 0.000 |
> | Findings | 0.176 | 0.001 |
> | Scans | 0.166 | 0.000 |
> | AI Assistant | 0.166 | 0.000 |
>
> A sweep of all 12 routes on Slow 3G, desktop and mobile, shows every route at ≤ 0.010. The worst is 0.010, from table rows on mobile Scans; the target is ≤ 0.05.
>
> Also fixed on the same screen: long unbroken text in AI replies (paths, rule IDs) overflowed the page horizontally on mobile. Messages now wrap (`overflow-wrap: anywhere`, single `minmax(0, 1fr)` column).
>
> 2 new `TopBar` unit tests; 90/90 pass.

*Addresses: Fix layout shifts; Fix Lighthouse performance problems. Fixes P8 and P9.*

16. **Top bar** (`TopBar.tsx`, `.topcontext` in `shell.css`): give it a fixed height on mobile from the first render, and a fixed-size placeholder until the project name arrives. Truncate long names with an ellipsis instead of wrapping to two lines.
17. **AI Assistant** (`AIAssistantPage.tsx`): render `.chatcontext` and `.chatcomposer` in their final position while `loading`, disabled rather than hidden. Give `.chatpanel` a stable `min-height`.
18. **Page placeholders** (`LoadingState`): reserve roughly the final layout height, so data arriving does not move content.

### Phase 5 — Load page code on demand

> **Status: done (2026-10-13).**
>
> | Item | Result |
> |---|---|
> | Lazy pages | Every console page is its own chunk via `lazyPage()` (`src/lib/lazyPage.ts`). |
> | Error boundary | One `PageErrorBoundary` plus `Suspense` wraps all pages. |
> | Chunk preloading | The current route's chunk starts downloading at once, in parallel with the session check and page data. |
> | Sign-in prefetch | Signing in prefetches the workspace chunk. |
> | Vendor chunk | `react`, `react-dom` and `react-router` are in a separate `vendor` chunk (`vite.config.ts`). |
>
> Bundle (gzip):
>
> | Before | After |
> |---|---|
> | One 101 KB bundle on every page | `vendor` 59 KB + `index` 17 KB on login (76 KB, 25% less). Each console page adds 0.7–17 KB (workspace 17 KB, Settings 3.9 KB). |
>
> The 70 KB login budget is not met (76 KB). React DOM alone is about 45 KB gzip.
>
> **Step 21a (stale-tab recovery):** done and verified in a real browser by returning 404 for the Settings chunk:
>
> | Case | Result |
> |---|---|
> | Missing once | One reload, then Settings opens |
> | Missing permanently | One reload, then the "This page could not be loaded" boundary with a Reload button; no loop |
>
> 7 new unit tests; 97/97 pass.
>
> Slow 3G, time until a page is usable:
>
> | Page | Phase 3 | Phase 5 |
> |---|---|---|
> | Overview | 5.1 s | 5.0 s |
> | Settings | 4.2 s | 4.2 s |
> | Knowledge Base | 4.6 s | 4.2 s |
> | Integrations | 4.2 s | 3.9 s |
> | AI Assistant | 6.2 s | 5.5 s |
> | Policies | 3.6 s | 3.3 s |
>
> A first build without chunk preloading was slower (Overview 5.9 s), because the page chunk waited for its data. Preloading fixed that.
>
> **Still above the 3 s target.** The remaining bytes per page (about 215 KB on Overview) are fonts: Inter 47 KB, plus JetBrains Mono 40 KB, which Overview pulls in for monospace IDs. That is Phase 8. The hidden collapsed-sidebar mark SVG (3.4 KB) is also downloaded while the sidebar is expanded.

*Addresses: Reduce JavaScript; Stop loading unused scripts; Lazy load below the fold; Fix Lighthouse performance problems. Fixes P10.*

19. `lazy()` the routed pages in `App.tsx`: `ProjectsPage`, `ProjectWorkspace`, `Policies`, `IntegrationPage`, `KnowledgeBase`, `Guardrails` and `Settings` (plus Findings and Scans if they are separate). Use the existing `<Suspense fallback={<LoadingState/>}>`.
20. Prefetch the workspace chunk right after a successful sign-in.
21. Put `react`, `react-dom` and `react-router` in a vendor chunk (`build.rollupOptions.output.manualChunks`), so app releases don't invalidate it in users' caches.
21a. **Stale-tab recovery after a deploy.** A tab opened before a release still references the old page files. After a deploy those files are gone, and `/assets/*` returns 404. Wrap each `lazy()` import so that when a chunk fails to load (`TypeError: Failed to fetch dynamically imported module` or a `ChunkLoadError`), the app reloads once to pick up the new `index.html`. Store a timestamp in `sessionStorage` so it cannot loop, and show the normal error state if the reload doesn't fix it. Add a unit test for the wrapper and an e2e check that deletes a chunk mid-session.

### Phase 6 — Images

> **Status: done (2026-10-13).**
>
> | Images | Before | After |
> |---|---|---|
> | Six login icons | PNG, 256/192 px, 163 KB | WebP at 2× display size (96/88 px), 16.6 KB |
> | Login photo | 214 KB JPG | 43 KB WebP |
> | **Login page total** | **377 KB** | **60 KB (−84%)** |
>
> - Originals moved to `docs/design-docs/frontend/login-brand/source-originals/` with re-encode notes.
> - Deleted the unused `public/securehub-security-hero.png` (1.7 MB, `git rm`, recoverable from git) and the retired `src/assets/brand-mark-3d.png` (untracked).
> - `vite.config.ts` sets `assetsInlineLimit: 0`, so sub-4 KB icons stay separate cached files instead of being inlined into the JS that every signed-in user downloads.
> - The collapsed-sidebar mark uses `loading="lazy"`: it is fetched only when the sidebar collapses. Verified in a real browser.
>
> Lighthouse on login: `modern-image-formats`, `uses-responsive-images` and `uses-optimized-images` all pass.
>
> | Preset | Performance | LCP | Page weight |
> |---|---|---|---|
> | Mobile | 99 | 2.0 s | 162 KiB |
> | Desktop | 100 | 0.5 s | 257 KiB |
>
> **Deviation from step 23:** no `<link rel="preload">` for the photo. `index.html` is shared by every route, so a static preload would make every signed-in desktop visitor download the 43 KB login photo. Desktop login LCP is already 0.5 s, so the preload brings no measurable benefit.

*Addresses: Compress images; Convert to modern formats; Improve LCP. Fixes P11 and P12.*

22. Resize and convert the six login icons to WebP at 96 and 88 px, as in the table above. Keep the `width` and `height` attributes.
23. Convert `login-story.jpg` to WebP (48 KB). Add `<link rel="preload" as="image" type="image/webp" media="(min-width:1024px)">`, because the photo is a CSS background the browser finds late. AVIF is optional.
24. Delete `public/securehub-security-hero.png` and `src/assets/brand-mark-3d.png`.

### Phase 7 — Remove unused code

> **Status: done (2026-10-13).** The scan was re-run on the current code before removing anything. Each candidate was confirmed by a repo-wide search covering `src`, tests, scripts and docs.
>
> | Item | Result |
> |---|---|
> | Files removed (`git rm`, recoverable) | `api/endpoints/intelligence.ts`, `components/Button.tsx`, `components/DataTable.tsx`, `features/findings/finding.types.ts`, `features/projects/project.types.ts`, `hooks/useDocumentVisibility.ts`, `hooks/useProject.ts`, `types/api.ts`, `types/common.ts` |
> | Declarations removed | `statusLabel`, `StatusIcon`, `AiGuardrails`, `AllScans` (an all-projects scans view no route renders), `RepositoryOption`, `withSearch`, `AiSettings`, and `AiProviderOption` (used only by `AiSettings`) |
> | Compiler checks | `noUnusedLocals` and `noUnusedParameters` are on in `tsconfig.json`. They immediately caught two imports left behind in `ScansPage.tsx`, now fixed. |
> | Kept on purpose | `components/Time.tsx`: unused, but **untracked** (created 2026-10-12 outside this work), so deleting it could not be undone. **Decision (2026-10-13): keep it**, as a ready-made date helper for upcoming work. |
> | Not done (step 27, optional) | The rejected logo-concept folders in `docs/design-docs/frontend/`. Awaiting team agreement. |
>
> The shipped bundle is unchanged: Vite was already tree-shaking this dead code. The gain is maintainability, plus the compiler guard against new dead code. A re-scan finds nothing else unused; typecheck, lint, 97/97 tests and the build pass.

*Addresses: Remove unused code; Reduce JavaScript. Fixes P13.*

25. Remove the files and exports listed in P13, one commit per area, after confirming each with `rg` and the unit tests.
26. Turn on `noUnusedLocals` and `noUnusedParameters` in `tsconfig.json`. They already pass, so turning them on stops new dead code.
27. Done (cleanup pass): deleted the rejected logo-concept folders in `docs/design-docs/frontend/` (`brand-logo`, `brand-logo-keystone`, `brand-logo-shield`, about 18 MB) and the retired dark variant in `brand-logo-sh/` (files, script entries and preview row).

### Phase 7b — Icons and buttons (audit 2026-10-13)

> **Status: done (2026-10-13).**
>
> | Area | Change |
> |---|---|
> | Integrations | `◆ ✈ ✦ ◈` replaced by Lucide `GitBranch`, `KeyRound`, `Sparkles`, `Send` and `HardDrive`; `● Connected` by `CircleCheck`. All icons are `aria-hidden`. |
> | Policies | `▣` replaced by `ShieldCheck`. |
> | Scan history sort headers | `ArrowUpDown` when unsorted, `ArrowUp`/`ArrowDown` on the active column (cobalt), `aria-sort` on each `th`, 32 px tall. |
> | "Open scan results" | Uses `ArrowRight` instead of a typed arrow. |
> | Integrations help text | "Settings → Notification" reworded to "in Settings, under Notifications". |
> | Touch screens | `linkbutton` is 32 px tall under `pointer: coarse`; desktop density unchanged. |
> | Guard test | New `tests/unit/noGlyphIcons.test.ts` fails if a text-character icon appears in `src`. |
>
> Live re-audit (352 controls): no text-character icons, every control named, none below 24 px. Sort headers are now 32 px; on touch, table links are 32 px.
>
> **Test fixes the change surfaced:**
> - Since Phase 5, router navigations wait for the lazy page chunk, so two routing tests that asserted the URL immediately after a click were timing-dependent under full-suite load. They now `waitFor` the navigation.
> - The scan table's "Findings" sort button now shares its accessible name with the sidebar link, which is correct for a column header. The test now scopes its queries to the sidebar.
>
> 98/98 tests pass on 8 consecutive full runs.

*Addresses: Convert to modern formats; Colour scheme matches the logo; accessibility of controls.*

**Audit method:** a code scan, plus a live check of all 352 buttons, links and selects on 11 pages at desktop (1440 px) and mobile (390 px) widths.

| Check | Result |
|---|---|
| Icon technology | **Modern.** All UI icons are Lucide inline SVG (vector, tree-shaken, `currentColor`, so they follow the palette). The dropdown arrow is a CSS SVG data URI. No PNG, JPG or icon font is used inside any control. |
| Login illustrations | Six photoreal raster icons, now WebP (Phase 6). Intentional login-only artwork per the visual-design skill, not UI icons. |
| Accessible names | **All 352 controls have one.** Icon-only buttons use `IconAction` (`aria-label` + `title`). |
| Target size | **No control below 24 × 24 px**, so WCAG 2.2 AA 2.5.8 passes. Some are below the 40 px design target: scan-history sort headers (28 px tall), and inline `linkbutton`s in tables and the people list (24 px tall). |
| Text-character "icons" | **Fail.** See the table below. |

Text characters used as icons:

| Where | Characters | Problem | Proposed fix |
|---|---|---|---|
| `IntegrationsPage.tsx` card icons | `◆ ✈ ✦ ◈` | Shapes depend on the user's font; `✈` can render as a colour emoji on some systems; they don't match the Lucide set; screen readers announce them ("black diamond") | Lucide icons with `aria-hidden`: `GitBranch` (GitHub), `Send` (Telegram), `Sparkles` (AI), `KeyRound` (Google/Microsoft identity), `HardDrive` (storage) |
| `IntegrationsPage.tsx` badge | `● Connected` | The dot is announced | `CircleCheck` icon with `aria-hidden` |
| `PoliciesPage.tsx` headings | `▣ {title}` | "Black square" is read before every policy title | `ShieldCheck` icon with `aria-hidden` |
| `ScanHistory.tsx` sort headers | `Date ↕` and four more | Always shows ↕, whatever the sort direction; the table has no `aria-sort` | `ArrowUpDown` when not sorted, `ArrowUp`/`ArrowDown` for the active column, plus `aria-sort` on the `th`; minimum height 32 px |
| `ScanHistory.tsx` drawer action | `Open scan results →` | A text arrow, inconsistent with the other buttons | `ArrowRight` icon with `aria-hidden` |

Also proposed:
- On touch screens only (`@media (pointer: coarse)`), give inline `linkbutton`s a 32 px minimum height. Desktop density stays the same.
- Add a unit test that fails if a text-character icon (`[\u2190-\u27BF]`) appears in a component outside `aria-hidden`.

### Phase 8 — Fonts

> **Status: done (2026-10-13).**
>
> | Change | Detail |
> |---|---|
> | Code font no longer loads everywhere | The only JetBrains Mono text on every console page was the `⌘K` search hint (`<kbd>`). It now uses the UI font, so the 40 KB code font loads only where real code is shown (the Integrations setup command, finding evidence). |
> | Metric-matched fallback | An `Inter Fallback` `@font-face` (Arial with Inter's metrics: size-adjust 107.4%, ascent 90.2%, descent 22.48%, line-gap 0%) is added to `--font-sans`, so text keeps its size and line breaks while Inter loads. |
> | **Step 28 (preload Inter): tried and reverted** | A/B test of the same build on Slow 3G, 3 runs each, medians: Policies 4.20 s with preload vs 3.16 s without; Overview 5.24 vs 4.84 s; Findings 5.02 vs 4.17 s. The high-priority font competes with the JS needed to render. Lighthouse (slow 4G) scored the same without it. |
>
> Results against Phase 5:
>
> | Measure | Phase 5 | Phase 8 |
> |---|---|---|
> | Weight per console page | 196–219 KB | 152–177 KB |
> | Slow 3G, Settings | 4.17 s | 3.78 s |
> | Slow 3G, Knowledge Base | 4.24 s | 3.85 s |
> | Slow 3G, AI Guardrails | 4.34 s | 3.83 s |
> | Slow 3G, AI Assistant | 5.46 s | 5.06 s |
> | Slow 3G, Overview | 4.97 s | 4.81 s |
> | Slow 3G, Policies | 3.28 s | 3.17 s |
>
> Lighthouse mobile (slow 4G):
>
> | Page | Performance | LCP | CLS |
> |---|---|---|---|
> | Login | 99 | 2.0 s | 0 |
> | Overview, Findings, Scans | 97 | 2.3 s | 0 |
> | AI Assistant | 97 | 2.5 s | 0 |
>
> **The 2.5 s mobile LCP target is now met on every page measured.** The Slow 3G ≤ 3 s target is still not met (3.2–5.1 s). The remaining time is mostly network round-trips on a 400 ms link: HTML → JS → session check → page data. 98/98 tests pass.

*Addresses: Optimise fonts; Improve LCP. Fixes P14.*

28. Preload the Inter roman woff2 in `index.html` (`as="font" type="font/woff2" crossorigin`). The italic and mono fonts load only when used.
29. Optional: a `size-adjust` fallback `@font-face`, so the swap from the system font causes no reflow.

### Phase 9 — Keep it fixed in CI

> **Status: done (2026-10-13).**
>
> **Frontend CI (`02-frontend-build.yml`, no backend):**
>
> | Check | Rule | Measured now |
> |---|---|---|
> | `npm run budget` (`scripts/check-bundle-budget.mjs`) | Initial JS ≤ 80 KB gzip | 75.0 KB |
> | | CSS ≤ 12 KB | 9.3 KB |
> | | Largest page chunk ≤ 25 KB | 17.0 KB |
> | | Each image ≤ 50 KB | Login photo 43 KB |
> | | No PNG/JPG/GIF in the bundle | None |
> | `npm run lighthouse` (`@lhci/cli@0.14.0` via `npx`, `lighthouserc.json`) on `/login`, 3 runs | Performance ≥ 0.9, accessibility ≥ 0.95, LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms, modern and responsive images | Performance 0.99, accessibility 1.00 on all 3 runs |
>
> Reports are uploaded as an artifact.
>
> **Local-stack CI (`03-local-acceptance.yml`):** after the acceptance tests, `npm run test:perf` (`tests/e2e/performance.spec.ts`) signs in as the seed owner and checks:
>
> | Check | Budget | Measured now |
> |---|---|---|
> | 10 console routes usable on Slow 3G (400 ms RTT, 400 kbit/s, 4× CPU) | ≤ 6 s (regression guard; the 3 s target is not yet reachable) | 3.1–5.1 s |
> | CLS on every route | ≤ 0.05 | ≤ 0.003 |
> | Longest task | ≤ 200 ms | 0 ms |
> | Mobile CLS on every route | ≤ 0.05 | — |
> | Findings with **2,000 synthetic findings** (API mocked for that page), worst filter interaction at 4× CPU | ≤ 200 ms | 56 ms |
> | Brand check in OS dark mode | `color-scheme: light`, no `data-theme`, no theme button, sidebar logo is the lockup SVG with no filter or blend | Passes |
>
> The 2,000-finding result means step 32's fallback (deferred filtering, virtualisation) is not needed.
>
> **Step 35 (accessibility):**
> - Card titles after the page `h1` on Overview and AI Assistant are now `h2.card-heading`, styled at the old h3 size, so they look the same. This fixes `heading-order`.
> - Scan links are named "<visible target>, inspect scan", so the accessible name starts with the visible text (WCAG 2.5.3). This fixes `label-content-name-mismatch`.
> - Lighthouse accessibility is 100 with no failing audits on Overview, Scans and AI Assistant.
>
> `frontend/web/AGENTS.md` handoff checks now include `npm run budget`, `npm run lighthouse` and `npm run test:perf`. 98/98 unit tests pass.
>
> **CI note:** `02`'s `npm run format:check` was failing on `ProjectsPage.tsx` and `SettingsPage.tsx`, two files outside this work. On 2026-10-13, at the team's request, both were formatted with Prettier. The change is line wrapping only (one `<p>` and one import list), and `format:check` now passes. `03` also stops at the pre-existing acceptance `token` check (Phase 2 note). The new performance step uses `if: always()`, so it still runs.

*Addresses: Run Lighthouse check; Test site with slow connection; Reduce interaction delays; Fix Lighthouse performance problems. Fixes P16 and P17.*

30. Commit this audit's measurement as `tests/e2e/performance.spec.ts`. It signs in with the seed account and visits all 12 routes, unthrottled and on Slow 3G with 4× CPU. Assert:

    | Measure | Threshold |
    |---|---|
    | Usable time on Slow 3G | ≤ 3 s |
    | CLS | ≤ 0.05 |
    | Long tasks | none > 200 ms |
    | Worst interaction while filtering Findings | ≤ 200 ms |

31. Lighthouse CI (`@lhci/cli`, mobile) on login, Overview, Findings, Scans and AI Assistant. Thresholds: performance ≥ 90, LCP ≤ 2.5 s, CLS ≤ 0.1.
32. A large-data run (seed about 2,000 findings). If filtering goes over 200 ms: use `useDeferredValue` for the filter text, memoise derived lists, then render rows in windows.
33. Bundle budget: login-route JS ≤ about 70 KB gzip (confirm after Phase 5).
34. A brand check in the e2e spec, run with the OS in dark mode as well:
    - the logo `<img>` loads the lockup SVG;
    - no CSS overrides its colours;
    - there is no theme switch;
    - `color-scheme` resolves to `light`.
35. Fix the accessibility issues found along the way: `heading-order` on Overview and AI Assistant, and the label-name mismatch on Scans.

### Phase 10 — Frontend skills for every page and every AI tool (after Phases 1–9)

> **Status: done (2026-10-13).**
>
> **Skills created:** 12 skills in `.apm/skills/`, all with the same template (read first, route and files, data, roles, layout and states, budget, do not, verify) and an `agents/openai.yaml`:
> - `securehub-frontend-shared`;
> - 11 page skills: login, projects, overview, scans, findings, project-settings, policies, integrations, knowledge-base, ai-assistant and ai-guardrails.
>
> Every path, link and quoted UI string was checked against the code.
>
> **Superseded after PR review (2026-10-13):** the 12 skills were merged into one `securehub-frontend` skill. The page skills repeated the shared budgets and checks and listed files graphify already finds, so only page rules the code cannot show were kept, in `references/pages.md`.
>
> **Deviation:** there is no `securehub-page-insights`. `/views/insights` and `/views/reports` redirect to Overview, so the Overview skill covers that data. Follow-up done (cleanup pass): the unrendered `Insights` component and `InsightsPage.tsx` were removed, `InsightMetrics` moved to `src/types/domain.ts`, and 38 CSS classes no page used were removed (built CSS 45.7 KB to 42.2 KB).
>
> **Drift fixed:**
> - The hand-made `securehub-visual-design` copies were removed. APM now deploys and records them, and the skill gained `agents/openai.yaml`.
> - `apm install` deployed all 14 local skills to `.claude/`, `.agents/` and `.kiro/`.
> - `apm.lock.yaml` `local_deployed_files` went from 24 to 144 entries. Pinned remote commits are unchanged.
> - `apm audit` reports no drift, and `apm install --frozen` passes.
>
> APM rewrites relative links in deployed copies to point at the `.apm` source, so the plan's "byte-identical copies" check was replaced by link resolution plus `apm audit`.
>
> **Routing:**
> - `AGENTS.md` now has the page-to-skill table and the skill-editing rule.
> - `frontend/web/AGENTS.md`, `CONTRIBUTING.md`, the Cursor rule and the PR template were updated. The PR template gained a skill-upkeep checkbox and `npm run budget`, and its stale `skills/` path and the Cursor rule's retired "hexagonal hub" wording were fixed.
>
> **CI:** `scripts/validate-skills.sh` runs from `validate-engineering-standards.sh` in workflow `01`. It was negative-tested against a broken link and an orphaned copy.
>
> **Discovery:** verified in Claude Code. Codex, Cursor, OpenCode and Kiro are not installed on the audit machine, so their checks are listed in `agent-tooling-setup.md` for manual confirmation.

*Addresses: Frontend skills for each page plus a shared skill, applied the same way for every AI tool.*

Runs last, so each skill describes the finished app: one light theme, the fixed logo, per-page data loaders, lazy routes, WebP images and performance budgets.

#### How skills are added today

| Item | Current practice |
|---|---|
| Source of truth | `.apm/skills/<skill-name>/`, holding `SKILL.md` (front matter `name:` equal to the folder name, plus `description:`), optional `references/*.md`, and `agents/openai.yaml` (the Codex display name and default prompt, used by `securehub-engineering-standards`) |
| Distribution | **APM 0.33.0** (`~/.local/bin/apm`), configured by `apm.yml` → `targets: claude, codex, cursor, opencode, kiro` and `includes: auto` |
| Deploy command | `apm install` writes each skill into the tool folders and records every file and hash in `apm.lock.yaml` under `local_deployed_files`. Clones run `apm install --frozen`. |
| Drift check | `apm audit` must report "No drift detected" |
| Repository check | `scripts/validate-engineering-standards.sh`, run in CI (`01-backend-validation.yml`) |
| Hand-written, not APM | `.cursor/rules/*.mdc` (scoped Cursor rules); `AGENTS.md` and `frontend/web/AGENTS.md` (routing for all tools) |

Where each tool reads the skills:

| Tool (`apm.yml` target) | Folder written by APM | How the tool finds it |
|---|---|---|
| Claude | `.claude/skills/<name>/` | Claude Code project skills |
| Codex | `.agents/skills/<name>/` | Codex reads `.agents/skills/`, plus `agents/openai.yaml` for its UI |
| Cursor | `.agents/skills/<name>/` (shared with Codex; there is no `.cursor/skills/`) | Cursor → Settings → Rules, Skills, Subagents |
| OpenCode | `.agents/skills/<name>/` (shared) | OpenCode skill discovery |
| Kiro | `.kiro/skills/<name>/` | Kiro project skills |

So one source folder produces 3 physical copies (`.agents`, `.claude`, `.kiro`) and covers all 5 tools.

#### Skills to create

| Skill (folder in `.apm/skills/`) | Covers | Main source files |
|---|---|---|
| `securehub-frontend-shared` | **Shared by every page:** app shell (sidebar, top bar, search, notifications), one light theme, `BrandLogo` usage, tokens and the logo colour palette, the per-page data-loader and polling pattern, lazy routes and `Suspense`, loading/empty/error states with reserved height (no layout shift), images (WebP, explicit size), fonts, accessibility (WCAG 2.2 AA), performance budgets, and how to add a new page | `App.tsx`, `routes.ts`, `layout/*`, `components/*`, `api/client.ts`, `hooks/usePolling.ts`, `styles/*`, `index.html`, `nginx.conf` |
| `securehub-page-login` | Login: lockup on the white form panel, navy photo panel, slogan, honest copy, mobile layout, no fake SSO | `auth/LoginPage.tsx`, `auth/AuthProvider.tsx`, `.login*` in `shell.css` |
| `securehub-page-projects` | Project list, create project, membership roles | `features/projects/ProjectsPage.tsx`, `projectList.ts` |
| `securehub-page-overview` | Project overview dashboard | `features/projects/DashboardPage.tsx`, `ProjectWorkspace.tsx` |
| `securehub-page-scans` | Scan configurations, SAST/DAST forms, schedules, scan history, active-scan polling | `features/scans/*` |
| `securehub-page-findings` | Findings list, filters, finding detail, export, large-list performance | `features/findings/*` |
| `securehub-page-project-settings` | Members, invitations, Telegram, project settings | `features/settings/SettingsPage.tsx`, `peopleDirectory.ts` |
| `securehub-page-policies` | Workspace policies | `features/settings/PoliciesPage.tsx` |
| `securehub-page-integrations` | Integrations | `features/settings/IntegrationsPage.tsx` |
| `securehub-page-insights` | Insights (also served at the `reports` route) | `features/intelligence/InsightsPage.tsx` |
| `securehub-page-knowledge-base` | Project and global security documents | `features/intelligence/KnowledgeBasePage.tsx` |
| `securehub-page-ai-assistant` | AI chat, provider choice, advisory-only output, stable composer layout | `features/ai/AIAssistantPage.tsx` |
| `securehub-page-ai-guardrails` | AI guardrails and governance settings | `features/ai/GuardrailsPage.tsx` |

`securehub-visual-design` stays as the brand and visual rule set (updated in Phase 1). `securehub-frontend-shared` links to it rather than repeating it.

#### Each page skill uses the same template

```
.apm/skills/securehub-page-<page>/
  SKILL.md            # ≤ 200 lines
  agents/openai.yaml  # interface.display_name, short_description, default_prompt (same shape as the engineering skill)
```

`SKILL.md` sections:

1. **Front matter**
   - `name: securehub-page-<page>`
   - `description:` saying when to use it, for example "Use when changing the Findings page: list, filters, detail, export, under `frontend/web/src/features/findings/`".
2. **Read first:** `securehub-frontend-shared`, `securehub-visual-design`, and the engineering skill's `typescript-react.md`.
3. **Route and files:** the path(s) from `routes.ts`, the owning components, and the API endpoint modules.
4. **Data:** which loader and API calls the page uses (from Phase 3), the polling interval, and the user roles allowed (Viewer, Editor, Owner) as the API enforces them.
5. **Layout and states:** the heading and support line, the loading placeholder size, the empty state, the error state, and mobile behaviour.
6. **Performance budget:** Slow-3G usable time ≤ 3 s, CLS ≤ 0.05, worst interaction ≤ 200 ms, and any page-specific risk (for example a large findings list).
7. **Do not:** page-specific traps, for example "do not refetch the full findings list on poll" or "do not hide the chat composer while loading".
8. **Verify:** the exact unit and e2e tests to run, the Lighthouse route, and screenshots at desktop and 390 px width.

#### Steps

1. Write the 13 skills in `.apm/skills/` from the template, using the code as it is after Phases 1–9. No hand-written copies.
2. **Fix the existing drift:**
   - delete the hand-made `securehub-visual-design` copies in `.agents/`, `.claude/` and `.kiro/`;
   - add `agents/openai.yaml` to `securehub-visual-design` so every local skill has the same shape.
3. Run `~/.local/bin/apm install`. This deploys all 15 local skills (13 new plus 2 existing) to `.agents/skills/`, `.claude/skills/` and `.kiro/skills/`, and records them in `apm.lock.yaml`.
4. Run `apm audit` and expect "No drift detected". On a fresh clone, run `apm install --frozen` and expect no changes.
5. **Routing documents** (every tool reads these):
   - `AGENTS.md` and `frontend/web/AGENTS.md`: add a "page → skill" table, and the rule "edit only `.apm/skills/`, then run `apm install`; never edit `.agents/`, `.claude/` or `.kiro/` copies".
   - `CONTRIBUTING.md`: add links to the shared skill and the page skills.
   - `.cursor/rules/third-party-design-skills.mdc`: add the new skills to its precedence list.
   - `docs/design-docs/frontend/agent-tooling-setup.md`: update the "Verify Cursor discovery" list.
6. **Validation in CI:** extend `scripts/validate-engineering-standards.sh`, or add `scripts/validate-skills.sh` called from it. For every folder in `.apm/skills/`, check that:
   - `SKILL.md` exists, `name:` equals the folder name, `description:` is not empty, and the file is ≤ 500 lines;
   - `agents/openai.yaml` exists;
   - every relative link in the skill resolves;
   - all three deployed copies exist and are byte-identical to the source;
   - the skill appears in `apm.lock.yaml` `local_deployed_files`;
   - there are no TODO markers.

   Also fail if a deployed `securehub-*` skill has no source in `.apm/skills/`.
7. **Discovery check in each tool**, recorded in `agent-tooling-setup.md` with the date and version:

   | Tool | How to check |
   |---|---|
   | Claude Code | skills list |
   | Codex | skills list or `/skills` |
   | Cursor | Settings → Rules, Skills, Subagents |
   | OpenCode | skills list |
   | Kiro | project skills |

   All 15 `securehub-*` skills must be visible in each.
8. **Upkeep:** a PR that changes a page's files must update that page's skill when its behaviour, data, route or rules change. Add this to the PR template checklist.

## Expected results

| Measure | Now | After the plan |
|---|---|---|
| Logo colours on every surface | Recoloured on dark | Always `#1f2d5c` + `#2563eb`, on a light surface |
| Themes | System, light and dark, user-switchable | One light theme, matching the logo |
| Frontend skills | 2 local skills, 1 not tracked by APM | 15 local skills (1 shared + 12 pages + 2 existing), deployed by APM to all 5 tools, `apm audit` clean, checked in CI |
| Off-palette brand blues | 12 values | 0 (the cobalt scale plus navy only) |
| Image weight on the login page | 377 KB | ≈ 64 KB |
| Shipped but unused images | 2.2 MB | 0 |
| JS over the wire, cold (prod) | 291 KB | ≈ 70–95 KB |
| JS on a repeat visit | 291 KB | ≈ 0 KB (cached) |
| Project page usable on Slow 3G | 6.0–7.5 s | ≤ 3 s |
| Mobile Lighthouse, console pages | 84–92 | ≥ 90 |
| Mobile LCP, console pages | 3.0–3.2 s | ≤ 2.5 s |
| Mobile CLS | up to 0.179 | ≤ 0.05 |
| API calls per page load | ≈ 22 | 3–6 |
| Idle background requests per minute | ≈ 48 | ≈ 4–14 |

## Decision taken

**One light theme, matching the logo. No dark or system theme, and no theme switch.** The logo is always shown on a light surface in navy `#1f2d5c` and cobalt `#2563eb`. It is never recoloured and never placed on a dark background.

## Out of scope (backend or infrastructure, for awareness only)

- **HTTP/2 or HTTP/3** at the edge would remove the 6-connection queue. It needs TLS termination in deployment.
- **The `/v1/auth/me` 401 on the login page** is expected behaviour. Removing it would mean changing the API contract.
- **Smaller polling payloads** (`findings?since=` or ETags) would need API support.
