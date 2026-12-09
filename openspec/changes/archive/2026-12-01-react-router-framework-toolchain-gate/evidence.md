# Toolchain gate evidence

Disposable worktree: `/private/var/folders/5q/5cn_zb2x5pzfnhktdy50ts640000gn/T/opencode/securehub-router-gate` on branch `toolchain-gate/react-router-framework`, created from `comatrix-1/Adopt-React-Router-framework` at `e35dcfc`. Main worktree `git status --porcelain` hash before and after creation: `fc76e9270ab1f0f5cbc60ffd5bc3f191770db826` (unchanged).

## 1.2 Baseline initial JS (unchanged app, `dist`)

Built with `npm ci --ignore-scripts && npm run build` (Vite 6.4.5) and measured with the one-off reader using the same regex + per-file `gzipSync` method as `scripts/check-bundle-budget.mjs`:

| File | gzip bytes |
| --- | ---: |
| `assets/index-rsvrJtbT.js` | 23,295 |
| `assets/vendor-DJMtQSD_.js` | 59,522 |
| **Total** | **82,817** = 80.88 KB (1 KB = 1024 bytes) |

Cross-check: `npm run budget` printed `initial JS [...]: 80.9 KB (budget 82 KB)` and `Bundle within budget.` Headroom to 82 KB (83,968 bytes): 1,151 bytes.

Baseline browser observation (preview server on `http://127.0.0.1:4173`): `/login` rendered the login split with heading `Sign in`, brand lockup, support copy, and the `Notifications` region; title `SecureHub`. Protected deep link `/projects/11111111-1111-4111-8111-111111111111/findings` redirected to `/login` and rendered the same login UI. Only console errors were the expected 401 from `/api/v1/auth/me` (no authenticated session), identical on both visits.

## 2.1-2.4 Toolchain wiring

- `npm ls react-router @react-router/dev @react-router/node` and both `package.json` / `package-lock.json` report 7.18.7 for all three. `@react-router/dev` stays a devDependency; `@react-router/node` had to move to `dependencies` because `@react-router/dev` checks that exact section when resolving the server runtime (it also wants `isbot`, added pinned at 5.2.5 so the plugin would not mutate `package.json` itself).
- `react-router.config.ts` contains `appDirectory: "src"` and `ssr: false`; root `.gitignore` line 9 ignores `.react-router/` (verified with `git check-ignore -v`). The proposal's `frontend/web/.gitignore` reference resolved to the repo's single existing `.gitignore` at the root.
- `src/root.tsx` preserves the old head exactly: `lang="en"`, `charSet="UTF-8"`, viewport `width=device-width, initial-scale=1`, theme colour `#1f2d5c`, `/favicon.svg`, `/apple-touch-icon.png`, title `SecureHub`, plus `Outlet`, `Meta`, `Links`, `ScrollRestoration` and `Scripts`. Styles moved from the removed `src/main.tsx` into `root.tsx` so `Links` still emits them. Grep of root-reachable sources found no import-time `window`, `document`, `localStorage` or `sessionStorage`.
- `src/entry.client.tsx` uses `hydrateRoot(document, <StrictMode><HydratedRouter /></StrictMode>)` inside `startTransition`, keeps the theme cleanup before hydration and calls `scheduleTelemetry()` afterwards, matching `main.tsx`.
- **Deviation from task 2.4 / design.md decision (approved during apply):** `plugins: [react(), reactRouter()]` boots but the browser throws `Identifier 'RefreshRuntime' has already been declared` (both plugins inject the React Refresh preamble) and renders nothing. `vite.config.ts` therefore registers only `reactRouter()`; `@react-router/dev` supplies React Refresh itself. `npm run dev` then starts cleanly at `http://127.0.0.1:5173` with only v8 future-flag warnings.
- `src/routes.ts` keeps all existing path helpers and adds `export default [route("*", "routes/catchall.tsx")] satisfies RouteConfig`. The catchall renders the unchanged `App` inside the same `AuthProvider` + `ToastProvider` wrappers as the old `main.tsx`. `git diff --name-only` shows no changes to `src/App.tsx` or any page module.

## 3.2 Boot and hydration

Dev server at `http://127.0.0.1:5173`, observed with Playwright:

| Requested route | Observed route | Result |
| --- | --- | --- |
| `/login` | `/login` | Login split, `Sign in` heading, brand lockup, support copy, `Notifications` region; title `SecureHub`. Same accessibility snapshot structure as baseline. |
| `/projects/11111111-1111-4111-8111-111111111111/findings` | `/login` | Protected deep link redirected to `/login` and rendered the same login UI, matching baseline. |

Hydration confirmed by React internals attached to `main` and `body` (`__reactFiber$…`, `__reactProps$…`) and no hydration/refresh console errors. The only console error on both routes was the expected 401 from `/api/v1/auth/me` (unauthenticated), identical to baseline.

## 4.1-4.3 Checks and initial-JS measurement

- **Vitest fallback used.** First `npm test` failed 20 suites with `Error: React Router Vite plugin can't detect preamble. Something is wrong.` (11 suites passed). Added `vitest.config.ts`, which derives from `vite.config.ts` and drops only the plugins returned by `reactRouter()`; all other build settings stay shared. Second `npm test`: **31 files / 184 tests passed**. One pre-existing React warning (`Received NaN for the children attribute` in `ProjectOverview` via `AppRouting.test.tsx`) remained but does not fail the suite.
- **Lint/format on generated types.** `@react-router/dev` writes `.react-router/types/**`; ESLint and Prettier flagged those generated files. Added `.react-router/**` to `eslint.config.js` ignores and `.react-router/` to `.prettierignore`. No app source rule was relaxed.
- **Build script.** With the router plugin registered, plain `vite build` exits 0 but emits nothing, so `npm run build` was switched to `react-router build` (in addition to `dev` → `react-router dev`) to meet task 4.2's expected `build/client` output. `npm run typecheck`, `npm run lint`, `npm run format:check` and `npm run build` all pass. `build/client/index.html` exists; the SSR bundle is emitted then removed (`Removing the server build ... due to ssr:false`), leaving only `build/client/` and `build/client/assets/`.
- **Initial JS after the change**, measured on `build/client/index.html` with the same regex + `gzipSync` reader as task 1.2:

| File | gzip bytes |
| --- | ---: |
| `assets/manifest-8b3f0ae5.js` | 360 |
| `assets/entry.client-Z1VGQWqi.js` | 647 |
| `assets/vendor-CTvYxxuw.js` | 89,496 |
| `assets/preload-helper-ckwbz45p.js` | 663 |
| `assets/root-CzgBINHe.js` | 376 |
| **Total** | **91,542** = 89.40 KB |

Delta from baseline: 91,542 - 82,817 = **+8,725 bytes (+8.52 KB)**. Against the 82 KB limit (83,968 bytes): **over by 8,574 bytes (8.38 KB)** — the gate's budget criterion fails. The growth is concentrated in the vendor chunk (59,522 → 89,496 gzip), which now carries the framework runtime. Note this counting method covers only the entry script and modulepreloaded JS; the catchall/App chunk is discovered at runtime and is not included in either baseline or post-change totals.

## 4.4 Go/no-go note

Posted on issue #44: https://github.com/Masters-2026-Team-10/SecureHub/issues/44#issuecomment-7302341527 (comment id 7302341527, author `comatrix-1`). It states **NO-GO under the current 82 KB budget**, backed by the boot/hydration observations, green check results, the 82,817 → 91,542 byte measurement (delta +8,725 bytes, 8,574 bytes over budget), and the Vitest fallback used. Verified via `gh api` after posting; the initial link to an unpushed evidence file was corrected to a plain workspace path.

## 5.1 Cleanup

Both background servers (baseline preview on 4173, framework dev on 5173) were stopped. `git worktree remove --force` discarded the disposable worktree and `git branch -D` deleted `toolchain-gate/react-router-framework`; `git worktree list` no longer contains it. The Playwright-generated `.playwright-mcp/` directory was removed from the main worktree. Main worktree `git status --porcelain` hash is again `fc76e9270ab1f0f5cbc60ffd5bc3f191770db826`, identical to the pre-gate snapshot; its only untracked path is `openspec/changes/react-router-framework-toolchain-gate/`, and `git status --porcelain -- frontend backend infra scripts .github` is empty. Pre-existing unrelated changes (APM license/config files) were left untouched.
