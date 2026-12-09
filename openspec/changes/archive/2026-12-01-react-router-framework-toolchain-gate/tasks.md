# Tasks

## 1. Setup and baseline

- [x] 1.1 Create a disposable worktree from the current branch and verify `frontend/web` is present while the main worktree's unrelated changes stay untouched.
- [x] 1.2 Build the unchanged app and record the baseline initial-JS gzip bytes by summing the entry script and modulepreloaded JS referenced by `dist/index.html`, using the same counting method as `scripts/check-bundle-budget.mjs`; verify the recorded number against the command output.

## 2. Toolchain wiring

- [x] 2.1 Install `@react-router/dev@7.18.7` and `@react-router/node@7.18.7`, bump `react-router` to `7.18.7`, and verify `npm ls react-router @react-router/dev @react-router/node` reports those exact versions in `package.json` and `package-lock.json`.
- [x] 2.2 Add `react-router.config.ts` with `appDirectory: "src"` and `ssr: false`, and verify the config file contains both settings.
- [x] 2.3 Replace `index.html` with `src/root.tsx` (charset, viewport, theme colour, icons and title from the old HTML plus `Outlet`, `Meta`, `Links`, `ScrollRestoration`, `Scripts`) and `src/entry.client.tsx` (`hydrateRoot` with `HydratedRouter`, theme cleanup and `scheduleTelemetry()`); verify the head metadata matches the old HTML and no browser global is read at import time by root-reachable modules.
- [x] 2.4 Register `reactRouter()` in `vite.config.ts` alongside `react()`, change `dev` to `react-router dev`, and add `.react-router/` to `.gitignore`; verify `npm run dev` starts without plugin errors.

## 3. Catchall route and boot check

- [x] 3.1 Turn `src/routes.ts` into a framework route table with one catchall route whose module renders the existing `App`, and verify `git diff` shows no changes to `src/App.tsx` or any page module.
- [x] 3.2 Open `/login` and a protected deep link in the browser and verify both hydrate and render the same UI as the baseline; record the observed routes and result.

## 4. Checks and measurement

- [x] 4.1 Run `npm test`; if Vitest reports a missing plugin preamble, isolate tests in a separate Vitest config that merges the build config without the router plugin, then verify the full suite passes.
- [x] 4.2 Run `npm run typecheck`, `npm run lint`, `npm run format:check` and `npm run build`, and verify all pass and that `build/client/index.html` exists with no server build output.
- [x] 4.3 Measure initial JS in `build/client/index.html` with the same gzip method used in task 1.2, and verify the delta from baseline and the result against the 82 KB limit are recorded.
- [x] 4.4 Post a go/no-go note on issue #44 with the boot result, check results, byte delta and any Vitest fallback used; verify the comment states a decision backed by the recorded evidence.

## 5. Cleanup

- [x] 5.1 Discard the disposable worktree and verify the main worktree contains only the OpenSpec change artifacts and no production code changes.

## Workflow follow-up

- Archive this change after the go/no-go note is posted.
- Feed the decision into a follow-up change for the route-by-route migration, including deployment-path, budget-script, Lighthouse and skill-document updates.

### Apply note

Task 2.4's literal `plugins: [react(), reactRouter()]` was replaced with `plugins: [reactRouter()]` during apply (user-approved): both plugins inject the React Refresh preamble, so dev boot rendered nothing with `Identifier 'RefreshRuntime' has already been declared`. See `evidence.md` for the boot evidence and the other toolchain deps (`@react-router/node` in `dependencies`, `isbot` pinned) required by `@react-router/dev`.
