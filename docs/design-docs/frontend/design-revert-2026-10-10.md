# Rejected redesign: selective revert record (2026-10-10)

The uncommitted "premium" redesign (glass, glow, 3D, Manrope/Syne fonts, carousel, toasts, assistant dock, bulk selection, new brand mark and imagery) was rejected. Presentation was reverted to the committed baseline; functional and accessibility fixes made during that work were kept. Nothing was committed, pushed or deployed.

## Recheck after rebase onto master (2026-10-10 21:31 +0800)

| Reference | SHA | Note |
|---|---|---|
| `Frontend_Enhancement_1` HEAD | `7dcaffc` | Merge of architecture PR #11. Up to date with `origin/master` (0 ahead, 0 behind) |
| `origin/master` | `7dcaffc` | Confirmed with `git fetch origin master` and `git ls-remote origin refs/heads/master` at 21:31 +0800 |
| Local `master` | `49085fe` | Still 47 commits behind `origin/master`. **Not used** as the product/API baseline |
| Earlier presentation commit | `20cfb06` | `git diff 20cfb06 origin/master -- frontend/web backend contracts` is empty. PR #11 changed only `docs/` |

Master does **not** contain the rejected presentation. `git grep` on `origin/master` finds no Manrope/Syne/premium-hero/AssistantDock/ThemeToggle/nexus files. Current `tokens.css`, `LoginPage.tsx`, `DashboardPage.tsx`, `index.html`, `main.tsx` and `LoadingState.tsx` match `origin/master` exactly.

A Direction 2 visual trial was applied and then removed on request. The frontend is back to this reverted tree. Recovery copies: `.local/direction2-backup-20261010/` (trial) and `.local/rebase-recheck-20261010/` (this recheck).

## Baseline

- Presentation baseline: **`origin/master` `7dcaffc`**, whose `frontend/web` tree is identical to **`20cfb06`**.
- Verification: a temporary worktree of the earlier HEAD was served on port 5174 and compared visually with the reverted tree; the worktree was removed afterwards. This pass compared the working tree to `7dcaffc` and re-confirmed the rejected assets are absent.

## Recovery copies (gitignored)

`.local/design-revert-backup-20261010/` contains:

| File | Contents |
|---|---|
| `unstaged.patch`, `staged.patch` | Exact pre-revert diffs (`git diff`, `git diff --cached`) |
| `worktree-vs-HEAD.patch` | Full binary diff of the working tree against HEAD |
| `untracked/`, `untracked-list.txt` | Copies of all 15 untracked files that existed before the revert |
| `status.txt`, `HEAD.txt` | `git status` and the HEAD SHA at backup time |
| `apm.lock.yaml.before-install` | Lockfile before the APM install in this task |

To restore the rejected work: `git apply .local/design-revert-backup-20261010/unstaged.patch` and copy files back from `untracked/`.

## Frontend files

| File | Action |
|---|---|
| `index.html`, `src/main.tsx`, `src/components/LoadingState.tsx`, `src/features/projects/DashboardPage.tsx`, `src/auth/LoginPage.tsx`, `src/features/findings/FindingList.tsx`, `tests/unit/Sidebar.test.tsx` | Restored to HEAD (presentation only) |
| `src/styles/{premium,identity,prism,cta}.css`, `public/{securehub-command-hero.webp,securehub-nexus.svg,securehub-premium-hero.png,securehub-prism-still.webp}`, `src/components/{BrandMark,ThemeToggle,WorkspaceIcon,Toast}.tsx`, `src/features/ai/AssistantDock.tsx`, `tests/unit/AssistantDock.test.tsx` | Untracked rejected files deleted (copies in backup) |
| `src/App.tsx` | Rejected wrappers removed. Kept: lazy-loaded AI page, `main#main-content`, project-ready loading guard, search results deep-linking with `?finding=`, Reports "verification scan" navigation, sign-out pending guard |
| `src/layout/TopBar.tsx` | Baseline look. Kept: `aria-hidden` menu glyph, `aria-expanded` on notifications, disabled "Signing out…" state |
| `src/layout/AppShell.tsx`, `src/styles/global.css` | Kept skip link to main content |
| `src/layout/Sidebar.tsx`, `src/styles/workspace.css` | Baseline look. Kept: mobile body scroll lock, focus trap that skips the hidden collapse button, closed mobile drawer hidden from assistive tech (`visibility: hidden`) |
| `src/layout/Search.tsx`, `src/styles/layout.css` | Baseline markup. Kept: combobox/listbox ARIA, arrow-key selection, Enter, Escape, Ctrl/⌘+K, outside-click close |
| `src/features/findings/FindingsPage.tsx` | Baseline look. Kept: severity sort by rank across Semgrep and ZAP vocabularies, labelled filter/sort controls, `aria-pressed` filters. Bulk selection removed |
| `src/features/scans/ScanHistory.tsx` | Removed mouse-only row click; kept labelled filter and disabled "View" for non-final scans |
| `src/features/settings/ReportsPage.tsx` | Toast removed. Kept: real navigation instead of a dead "Request retest" button, object-URL cleanup, accurate status pill |
| `src/features/settings/IntegrationsPage.tsx` | Kept the corrected launcher path |
| `src/features/ai/AIAssistantPage.tsx` | Baseline markup and copy. Kept: request cancellation/versioning, loading and error announcements, optimistic message rollback, form-based composer, citation links (with a fix for the missing `?` when a finding has no scan) |
| `src/components/ConnectivityBanner.tsx` | Kept (offline notice using baseline `.alert.warn`) |
| `tests/unit/Search.test.tsx`, `tests/unit/FindingsPage.test.tsx` | Added tests for keyboard search selection and severity ranking |

## Reviewed separately, left unchanged

The launcher move (`securehub` → `scripts/local_setup/securehub`, `scripts/securehub.ps1` → `scripts/local_setup/securehub.ps1`) and its updates in `.gitattributes`, `.github/workflows/01-backend-validation.yml`, `03-local-acceptance.yml`, `CONTRIBUTING.md`, `README.md`, `docs/design-docs/operations.md`, `docs/design-docs/repository-structure.md`, `infrastructure/digitalocean/README.md` and `scripts/test-windows-launcher.ps1` are a separate change, not part of the visual redesign. `docs/acceptance.md` was deleted on `7dcaffc` (PR #11); it is no longer in the working tree.

## Verification after revert

- Recheck after rebase (2026-10-10 21:32 +0800): `npm run format`, `format:check`, `lint`, `typecheck`, `test` (13 files, 26 tests), `build` all pass.
- `dist/` contains only `index.html`, hashed JS/CSS and `securehub-security-hero.png`; no Google Fonts, Lucide, or rejected premium assets.
- Browser on Vite `127.0.0.1:5173` at 1440×900: restored navy rail, hero, Inter tokens — not the rejected glass/glow design and not the Direction 2 trial.
- Pre-existing at `7dcaffc` (not introduced): dashboard horizontal overflow at 390 px; axe colour-contrast failures recorded in `design-directions.md`.

## Backend preservation (rechecked 2026-10-10, this pass)

`git diff HEAD -- backend/ contracts/` and `git diff origin/master -- backend/ contracts/` are empty. No backend, API-contract, scanner, queue, auth-policy, or deployment files were edited in this pass.

The only infrastructure file already dirty before this pass is `infrastructure/digitalocean/README.md` (one launcher-path wording change from the earlier local-setup move). It was left as found.

Launcher/CI/doc path updates (`scripts/local_setup/securehub`, workflow YAML, README links) remain outside the design revert, as recorded above.
