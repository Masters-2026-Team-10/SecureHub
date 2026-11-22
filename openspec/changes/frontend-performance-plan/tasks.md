# Tasks

## 1. Phase 1 — One light theme, the logo and its colours

- [ ] 1.1 Delete `src/hooks/useTheme.ts`, the `applyStoredTheme()` call in `main.tsx`, and the theme button/labels in `Sidebar.tsx`; remove stale `theme` key from `localStorage` on start-up
- [ ] 1.2 Set `:root { color-scheme: light; }` in `tokens.css`; replace each of the 49 `light-dark(a, b)` values with `a`; delete `:root[data-theme="light"]`, `:root[data-theme="dark"]`, and `@media (prefers-color-scheme: dark)` blocks; change `.login { color-scheme: dark }` to light in `shell.css`
- [ ] 1.3 Apply brand colours from the logo: navy `#1f2d5c` for headings/active nav/login photo overlay, cobalt `#2563eb` for primary actions/links/focus, cobalt scale (50–700) for soft fills/borders/hover; keep status colours distinct
- [ ] 1.4 Set `<meta name="theme-color" content="#1f2d5c">` in `index.html`
- [ ] 1.5 Add `securehub-lockup-light.svg` and `securehub-mark-light.svg` to `src/assets/brand/` from `docs/design-docs/frontend/brand-logo-sh/`; create `BrandLogo` component (`` with explicit width/height, `alt="SecureHub"`); delete `brandMarkPaths.ts`, `--brand-ink`/`--brand-shield` tokens, white-gradient wordmark CSS
- [ ] 1.6 Move the lockup to the top of the white form panel on login; keep photo panel on desktop with `#1f2d5c` overlay and white slogan; mobile hides photo
- [ ] 1.7 Replace `favicon.svg` with shield on white rounded square (no `prefers-color-scheme` rule); add 180 px `apple-touch-icon.png`
- [ ] 1.8 Verify: screenshot login/sidebar/console pages in OS dark mode; confirm no changes; sample logo pixels (only `#1f2d5c` and `#2563eb`); confirm theme button gone and `document.documentElement.dataset.theme` never set
- [ ] 1.9 Update `.apm/skills/securehub-visual-design/` and `frontend/web/AGENTS.md`; run typecheck, lint, 78/78 unit tests, build

## 2. Phase 2 — Serve the frontend properly (`nginx.conf`)

- [ ] 2.1 Add `gzip on` (level 5–6) for `text/html`, `text/css`, `application/javascript`, `application/json`, `image/svg+xml`; add `gzip_proxied any` and `gzip_vary on`
- [ ] 2.2 Set `location /assets/` → `Cache-Control: public, max-age=31536000, immutable`; `index.html` and `favicon.svg` → `Cache-Control: no-cache`
- [ ] 2.3 Keep `/api/` proxy and `try_files` unchanged; rebuild the `web` image; verify with `curl -I` (gzip + immutable on bundle, `no-cache` on `index.html`)
- [ ] 2.4 Add gzip/cache assertions to `tests/acceptance/run.sh`

## 3. Phase 3 — Load only the data each page needs

- [ ] 3.1 Create `src/features/projects/projectData.ts` mapping each page to needed/polled data; split `loadProject()` in `App.tsx` into per-page loaders (shell, overview, findings, scans, settings, AI pages, knowledge base, insights)
- [ ] 3.2 Keep loaded data in `App` state keyed by project; prefetch next likely page's data on idle network (skip on Save-Data or 2G)
- [ ] 3.3 Set polling: scans 1.5 s while active (backoff 5/10/30 s), findings/dashboard on overview/findings only, notifications 30 s everywhere; stop full findings re-download on pages that don't show it
- [ ] 3.4 Add 10 new unit tests; verify 88/88 pass; measure Slow-3G usable time per page

## 4. Phase 4 — Fix layout shifts

- [ ] 4.1 Give `.topcontext`/`TopBar.tsx` a fixed mobile height with fixed-size placeholder until project name arrives; truncate long names with ellipsis
- [ ] 4.2 Render `.chatcontext`/`.chatcomposer` in final position while loading (disabled); give `.chatpanel` stable `min-height`; fixed height message log with internal scroll
- [ ] 4.3 Add 2 new `TopBar` unit tests; verify 90/90 pass; measure CLS on all 12 routes (≤ 0.05)
- [ ] 4.4 Fix long unbroken text overflow in AI replies (`overflow-wrap: anywhere`, single `minmax(0, 1fr)` column)

## 5. Phase 5 — Load page code on demand

- [ ] 5.1 `lazy()` routed pages in `App.tsx` via `lazyPage()`; add `PageErrorBoundary` + `Suspense` wrapper; chunk preloading starts with session check; sign-in prefetches workspace chunk
- [ ] 5.2 Put `react`, `react-dom`, `react-router` in vendor chunk via `vite.config.ts` `manualChunks`
- [ ] 5.3 Implement stale-tab recovery: wrap `lazy()` imports; on chunk load failure reload once (sessionStorage timestamp prevents looping); show error boundary if reload fails; add unit test and e2e check
- [ ] 5.4 Add 7 new unit tests; verify 97/97 pass; measure Slow-3G usable time per page

## 6. Phase 6 — Images

- [ ] 6.1 Resize and convert six login icons to WebP at 96/88 px with explicit width/height; convert `login-story.jpg` to WebP (48 KB); add `loading="lazy"` to collapsed-sidebar mark
- [ ] 6.2 Delete `public/securehub-security-hero.png` (1.7 MB) and `src/assets/brand-mark-3d.png` (544 KB); move originals to `docs/design-docs/frontend/login-brand/source-originals/`
- [ ] 6.3 Set `vite.config.ts` `assetsInlineLimit: 0`; verify Lighthouse `modern-image-formats`, `uses-responsive-images`, `uses-optimized-images` pass on login

## 7. Phase 7 — Remove unused code

- [ ] 7.1 Confirm each P13 candidate via repo-wide search (src, tests, scripts, docs); remove `api/endpoints/intelligence.ts`, `components/Button.tsx`, `components/DataTable.tsx`, `features/findings/finding.types.ts`, `features/projects/project.types.ts`, `hooks/useDocumentVisibility.ts`, `hooks/useProject.ts`, `types/api.ts`, `types/common.ts`
- [ ] 7.2 Remove declarations: `statusLabel`, `StatusIcon`, `AiGuardrails`, `AllScans`, `RepositoryOption`, `withSearch`, `AiSettings`, `AiProviderOption`
- [ ] 7.3 Turn on `noUnusedLocals` and `noUnusedParameters` in `tsconfig.json`; fix any imports left behind; verify typecheck, lint, 97/97 tests, build

## 8. Phase 7b — Icons and buttons

- [ ] 8.1 Replace text-character icons (`◆ ✈ ✦ ◈ ● ▣ ↕ →`) with Lucide icons (`GitBranch`, `KeyRound`, `Sparkles`, `Send`, `HardDrive`, `CircleCheck`, `ShieldCheck`, `ArrowUpDown`, `ArrowUp`, `ArrowDown`, `ArrowRight`); all `aria-hidden`
- [ ] 8.2 Give inline `linkbutton`s 32 px min height on `@media (pointer: coarse)`; scan-history sort headers 32 px with `aria-sort`
- [ ] 8.3 Add `tests/unit/noGlyphIcons.test.ts` failing if text-character icon (`[←-➿]`) appears outside `aria-hidden`; verify 98/98 tests on 8 consecutive runs

## 9. Phase 8 — Fonts

- [ ] 9.1 Add `Inter Fallback` `@font-face` (size-adjust 107.4%, ascent 90.2%, descent 22.48%, line-gap 0%) to `--font-sans`; JetBrains Mono loads only where real code is shown
- [ ] 9.2 Document preload decision (tried and reverted: competes with JS on Slow 3G); italic and mono fonts load only when used

## 10. Phase 9 — Keep it fixed in CI

- [ ] 10.1 Add `scripts/check-bundle-budget.mjs` (initial JS ≤ 80 KB gzip, CSS ≤ 12 KB, largest page chunk ≤ 25 KB, each image ≤ 50 KB, no PNG/JPG/GIF in bundle); add `02-frontend-build.yml` CI job
- [ ] 10.2 Add `@lhci/cli@0.14.0` Lighthouse CI on `/login` (performance ≥ 0.9, accessibility ≥ 0.95, LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms, modern/responsive images)
- [ ] 10.3 Add `tests/e2e/performance.spec.ts` (10 routes usable on Slow 3G ≤ 6 s, CLS ≤ 0.05, long tasks ≤ 200 ms, 2000-finding filter ≤ 200 ms, brand check in OS dark mode); add to `03-local-acceptance.yml`
- [ ] 10.4 Fix accessibility: `heading-order` on Overview/AI Assistant, label-content-name on Scans; verify Lighthouse accessibility 100

## 11. Phase 10 — Frontend skills for every page and every AI tool

- [ ] 11.1 Create 13 skills in `.apm/skills/` (`securehub-frontend-shared` + 12 page skills) from the shared template; add `agents/openai.yaml` to each
- [ ] 11.2 Fix existing drift: delete hand-made `securehub-visual-design` copies in `.agents/`, `.claude/`, `.kiro/`; add `agents/openai.yaml` to `securehub-visual-design`
- [ ] 11.3 Run `~/.local/bin/apm install`; run `apm audit` expecting "No drift detected"; run `apm install --frozen` on fresh clone expecting no changes
- [ ] 11.4 Update routing documents (`AGENTS.md`, `frontend/web/AGENTS.md`, `CONTRIBUTING.md`, `.cursor/rules/third-party-design-skills.mdc`, `docs/design-docs/frontend/agent-tooling-setup.md`)
- [ ] 11.5 Add `scripts/validate-skills.sh` to CI; verify each skill: `SKILL.md` exists, `name:` equals folder, `description:` non-empty, ≤ 500 lines, `agents/openai.yaml` exists, all links resolve, copies byte-identical, in `apm.lock.yaml`, no TODOs
