---
name: securehub-frontend
description: Rules for any change under frontend/web in SecureHub. Use for the app shell (sidebar, top bar, search, notifications), routing and lazy pages, per-page data loading and polling, the logo and single light theme, icons, images, fonts, layout stability, accessibility, performance budgets, adding a page, or any page (login, projects, overview, scans, findings, settings, knowledge base), action-result toasts, or AI actions.
---

# SecureHub frontend

Read with [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md) (brand and copy) and [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) (code standards). Before changing a page, read its section in [`references/pages.md`](references/pages.md): it lists only the rules the code does not make obvious.

## Finding a page's code

Do not rely on a file list here. `frontend/web/src/routes.ts` maps each path to a page, and `PAGE_LOADERS` names its lazy module. For related files, tests and callers, run `~/.local/bin/graphify query "<page or component>"` (or `~/.local/bin/graphify explain "<Component>"`) before searching by hand.

## Shell and routing

- `frontend/web/src/App.tsx` owns session, project selection, data and polling; `frontend/web/src/routes.ts` maps paths to pages. Do not add a second router, HTTP client or global store.
- Every console page is lazy: `PAGE_LOADERS` + `lazyPage()` (`frontend/web/src/lib/lazyPage.ts`) inside one `PageErrorBoundary` + `Suspense`. `pageLoader()` starts the current route's chunk in parallel with the session check and data.
- The top bar's key icon opens `ChangePasswordDialog` (`src/auth/`), loaded on demand through `PAGE_LOADERS.changePassword`. Keep `Modal`'s `onClose` stable (`useCallback`): a new function on each render refocuses the first field.
- A missing chunk after a deploy reloads once (sessionStorage guard), then shows `This page could not be loaded`.
- Router navigations are transitions: tests must `waitFor` location changes, not assert immediately.

## Data and polling (`frontend/web/src/features/projects/projectData.ts`)

- Each page declares what it renders in `PROJECT_TAB_RESOURCES` / `PAGE_RESOURCES`; the shell adds `notifications`. Loaded data is kept per project; switching projects clears it.
- Live data per page in `liveResourcesFor`. Intervals from `pollInterval`: 1.5 s while a scan is active, else 5 s -> 10 s -> 30 s while unchanged. Notifications every 30 s. Polling pauses when the tab is hidden. Do not poll faster or add a page-local timer.
- After the page is ready, Overview/Scans/Findings data is prefetched when idle, except on Save-Data or 2G.
- New fetch: add a `ResourceKey` and a loader in `fetchResource`, map it to the page, and update `tests/unit/projectData.test.ts`.
- Role checks in the client only hide controls; the API is the authority. Never show data the API did not return.

## Brand and theme

- One light theme (`color-scheme: light`); no `light-dark()`, `prefers-color-scheme`, `data-theme` or theme switch.
- Logo: `<BrandLogo variant="lockup"|"mark" height={…} />` (`frontend/web/src/components/BrandLogo.tsx`), the supplied SVGs unchanged (navy `#1f2d5c`, cobalt `#2563eb`), on light surfaces only. Sidebar: lockup 32 px, mark when collapsed (`loading="lazy"`); the collapsed desktop rail must not scroll vertically (`overflow: visible` keeps hover labels) and sits at `z-index: 25`, above page content and the topbar but below the drawer and modals, so hover labels are never covered.
- Colours: tokens in `frontend/web/src/styles/tokens.css` only (cobalt 50-700 scale + navy; status colours stay distinct).

## Icons, images, fonts

- Icons: Lucide components with `aria-hidden`; icon-only buttons use `IconAction` (label + title). No text characters as icons (`tests/unit/noGlyphIcons.test.ts` enforces it).
- Images: WebP (photos, illustrations) or SVG, sized to 2x display, explicit `width`/`height`. `assetsInlineLimit: 0` keeps them out of JS. No PNG/JPG in the bundle (`npm run budget` fails).
- Fonts: Inter with a metric-matched `Inter Fallback`; JetBrains Mono only for real code (`code`, `pre`, `.mono`), never for UI hints. Do not preload fonts (measured slower on Slow 3G).

## Layout stability and accessibility

- Reserve space for anything that arrives later (top bar project switch, chat log, placeholders); target CLS <= 0.05.
- Heading order: one `h1`, card titles `h2.card-heading`. Accessible names start with the visible text (WCAG 2.5.3). Sortable tables set `aria-sort`.
- Targets >= 24 px everywhere; inline `linkbutton` grows to 32 px on touch (`pointer: coarse`). WCAG 2.2 AA contrast.

## Security and AI

- Never collect or display provider keys, client secrets, bot tokens or session tokens, and never put them in browser storage. `localStorage` holds only the selected project id.
- AI output is advisory: never label it a decision or let it change finding state. Prompts are built server-side.
- AI actions call the API directly and report a failure through `useToast()` with a fixed, generic message; never show the API's error detail (a 503 `AI unavailable: …` names server env vars and models). Do not fetch or store AI status in the client. Show the model that produced an advisory, never a provider name.

## Budgets and checks

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.
- `npm run budget`: initial JS <= 82 KB gzip, CSS <= 12 KB, largest page chunk <= 25 KB, each image <= 50 KB, no legacy formats.
- `npm run lighthouse` (CI, `/login`): performance >= 0.9, accessibility >= 0.95, LCP <= 2.5 s, CLS <= 0.1.
- `npm run test:perf` (local stack): Slow 3G per route, CLS, long tasks, 2,000-finding filtering, brand and theme.

## Adding a page

1. Add the path to `routes.ts`, a loader to `PAGE_LOADERS` and `pageLoader()`, and render it inside the existing `Suspense`.
2. Declare its resources and live data in `projectData.ts`; add it to the route list in `tests/e2e/performance.spec.ts`.
3. If the page has rules the code cannot show, add a short section to `references/pages.md` and run `apm install`.

## Verify

From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light). Update `references/pages.md` in the same change when a page rule changes.
