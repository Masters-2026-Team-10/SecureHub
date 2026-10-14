# Agent tooling and design-resource setup

Development tooling only. Nothing here is imported by `frontend/web/src` or shipped in `dist/`. Checked on macOS 26 (arm64) with Node 26.10 and npm 11.19.1 on 2026-10-10. CI (`02-frontend-build.yml`) uses Node 22.13.0.

## 1. APM (Microsoft Agent Package Manager)

| Item | Value |
|---|---|
| Version | 0.33.0 (`18c4c43`), the version that wrote `apm.lock.yaml` |
| Licence | MIT |
| Install method | Official standalone installer, `VERSION=v0.33.0 sh install.sh` from `https://aka.ms/apm-unix`, which verifies a SHA-256 checksum and never uses `sudo`. `brew install apm` was tried first and failed twice on a Homebrew `openssl@3` keg lock while upgrading `openssl@4` and `python@3.14`, so the system Homebrew was left unchanged |
| Location | `~/.local/bin/apm` and `~/.local/lib/apm` |
| PATH | The installer did not edit shell profiles (non-interactive shell). Add `export PATH="$HOME/.local/bin:$PATH"` to `~/.bash_profile` or `~/.zshrc` |
| Verify | `apm --version` → `Agent Package Manager (APM) CLI version 0.33.0 (18c4c43)`; `apm audit` → `No drift detected` |
| Remove | `rm -rf ~/.local/bin/apm ~/.local/lib/apm` |

### Repository state

`apm.yml` keeps its targets (`claude`, `codex`, `cursor`, `opencode`, `kiro`), `includes: auto`, the graphify dependency and `mcp: []`. The graphify pin (`6478eb71237c86ee5fb6a35c702835e987ca445d`) and its 231 deployed files per target are unchanged.

| Change | Reason |
|---|---|
| `apm install --frozen` deployed `.apm/skills/securehub-engineering-standards` to `.agents/skills/`, `.claude/skills/` and `.kiro/skills/` | Demonstrated gap: the local skill had never been deployed, so no agent could discover it |
| Added `nextlevelbuilder/ui-ux-pro-max-skill/.claude/skills/ui-ux-pro-max#v2.15.0` | MIT, free, offline Python standard-library search over design data |
| Added `addyosmani/web-quality-skills` at `afa8da94` with skills `accessibility`, `performance`, `core-web-vitals`, `best-practices` | MIT; WCAG 2.2, Core Web Vitals and performance review checklists |
| Repaired links in `AGENTS.md`, `frontend/web/AGENTS.md`, `CONTRIBUTING.md`, `README.md` from `skills/…` to `.apm/skills/…` | The skill moved in `b156c6a`; `scripts/validate-engineering-standards.sh` already used the new path and passes |

**Why there is no `.cursor/skills/`.** APM deliberately deploys Cursor, Codex and OpenCode skills to the shared `.agents/skills/` directory (APM targets matrix), and Cursor loads project skills from `.agents/skills/` (Cursor docs, "Skill directories"). The lockfile records these under target `codex`. `opencode` is active when `.opencode/` exists; its skills still share `.agents/skills/`.

**Audit notes.**
- `apm audit` reports three info-level "unusual characters" findings. A scan for zero-width, bidirectional and tag characters found only the intentional zero-width space in graphify's `llm.py` prompt-injection sentinel.
- APM warns that `Graphify-Labs/graphify` has no `#ref` in `apm.yml`. The lockfile pins the commit, so the manifest was left unchanged; add `#6478eb71…` if you want the pin visible in the manifest.

**Windows.** With Git for Windows' default `core.autocrlf=true`, `apm install` fails with `Content hash mismatch` because APM's clone is converted to CRLF. Reproduced on 2026-10-14: a fresh install with `core.autocrlf=true` fails on `addyosmani/web-quality-skills`, and the same install with `false` succeeds. Run `git config --global core.autocrlf input` (the Windows launcher's `setup` does this), then rerun `apm install`. Never use `apm install --update` to accept the CRLF hashes; see "Windows troubleshooting" in `README.md`.

**Reproduce on a clone:** `apm install --frozen`. **Remove one package:** `apm uninstall <package>` (it updates `apm.yml`, the lockfile and the deployed folders).

### Verify Cursor discovery

Open Cursor Settings → Rules, Skills, Subagents. These should appear as project skills:
- `securehub-engineering-standards`
- `securehub-visual-design` (handwritten; one light theme, fixed SH shield logo)
- `securehub-frontend` (shared rules, with page-specific rules in `references/pages.md`; graphify handles navigation)
- `graphify`
- `ui-ux-pro-max`
- `accessibility`
- `performance`
- `core-web-vitals`
- `best-practices`

On disk, each is a folder in `.agents/skills/` containing a `SKILL.md` whose `name:` matches the folder.

### Discovery check (2026-10-13)

| Tool | Reads | Result |
|---|---|---|
| Claude Code | `.claude/skills/` | **Verified**: lists all 14 `securehub-*` skills |
| Codex | `.agents/skills/` (+ `agents/openai.yaml`) | Deployed, 14 skills; CLI not installed on the audit machine, so confirm with `/skills` |
| Cursor | `.agents/skills/` | Deployed, 14 skills; confirm in Settings → Rules, Skills, Subagents |
| OpenCode | `.agents/skills/` | Deployed, 14 skills; confirm in its skills list |
| Kiro | `.kiro/skills/` | Deployed, 14 skills; confirm in project skills |

`apm audit`: no drift. `scripts/validate-skills.sh` (run by `validate-engineering-standards.sh` in CI) checks names, descriptions, `agents/openai.yaml`, links in the source and in every deployed copy, lockfile records, and orphaned copies.

## 2. Scoped Cursor rules (handwritten, not APM-managed)

| File | Scope | Purpose |
|---|---|---|
| `.cursor/rules/web-interface-guidelines.mdc` | `frontend/web/src/**`, `index.html` | Vercel Web Interface Guidelines `AGENTS.md`, verbatim at commit `434b7f91`, with its MIT licence appended. A SecureHub header sets precedence (WCAG 2.2 ratios over APCA) |
| `.cursor/rules/third-party-design-skills.mdc` | `frontend/web/**` | Precedence of SecureHub rules over third-party skills, the rejected visual styles, and the working path for the UI UX Pro Max script |

To update the guidelines, fetch `AGENTS.md` and `LICENSE` at a new commit and replace the body below the header.

## 3. MCP servers for Cursor

`.cursor/mcp.json` (official Cursor project MCP configuration):

| Server | Version | Licence | Settings | Verified |
|---|---|---|---|---|
| `chrome-devtools` | `chrome-devtools-mcp@1.10.1` | Apache-2.0 | `--isolated` (temporary Chrome profile, so your signed-in browser sessions are not exposed), `--no-usage-statistics` plus `CHROME_DEVTOOLS_MCP_NO_USAGE_STATISTICS=1` (Google telemetry is on by default) | `initialize` and `tools/list` over stdio return 30 tools, including `lighthouse_audit`, `performance_start_trace` and `performance_analyze_insight` |

Enable it in Cursor → Settings → MCP (Cursor asks before starting new project servers). It needs Google Chrome stable (installed) and Node 20.19+. Remove it by deleting the entry.

## 4. Graphify CLI

| Item | Value |
|---|---|
| Package | `graphifyy==0.9.80` (Apache-2.0), the version matching the pinned skill commit |
| Location | Virtual environment `~/.local/share/graphify-venv`, symlinked as `~/.local/bin/graphify` |
| Verify | `graphify --version` → `graphify 0.9.80` |
| Graph | `graphify update .` (AST only, no LLM or API key) rebuilt `graphify-out/` after this task with 3,599 nodes, 5,939 edges and 237 communities. `graphify-out/` is gitignored. SQL and Terraform files were skipped (optional extras `graphifyy[sql]` and `graphifyy[terraform]` are not installed) |
| Remove | `rm -rf ~/.local/share/graphify-venv ~/.local/bin/graphify graphify-out` |

## 5. Frontend dev dependencies (npm, not shipped)

| Package | Version | Licence | Use |
|---|---|---|---|
| `axe-core` | 4.14.0 | MPL-2.0 (unmodified use, no obligations) | `tests/unit/Accessibility.test.tsx` runs WCAG 2.0/2.1/2.2 A and AA rules on sign-in, navigation (desktop and mobile) and the findings list in jsdom. Colour contrast is disabled there because jsdom does no layout |
| `@playwright/test` | 1.64.0 | Apache-2.0 | `npm run test:e2e` (`playwright.config.ts`, `tests/e2e/review.spec.ts`) at desktop 1440×900 and mobile 390×844 |
| `@axe-core/playwright` | 4.13.0 | MPL-2.0 | Real-browser axe pass, including colour contrast and target size |

Chromium for Playwright (browser build `chromium-1248` and its headless shell) is in `~/Library/Caches/ms-playwright`. Reinstall it with `npx playwright install chromium`.

Run the browser review against the local stack:

```bash
cd frontend/web
SECUREHUB_E2E_EMAIL=owner@demo.local SECUREHUB_E2E_PASSWORD="<LOCAL_DEMO_PASSWORD from .env>" npm run test:e2e
```

Without credentials, only the sign-in page is checked. `test:e2e` is intentionally not part of `npm test` or CI, because it needs the running API and currently reports baseline accessibility failures (see `design-directions.md`, "Baseline audit").

## 6. Reference repositories

`scripts/fetch-design-references.sh` shallow-clones pinned commits into the gitignored `.local/references/`. A second run is a no-op. These are read-only references; do not import or copy code from them without checking the licence in the catalogue.

| Folder | Repository @ commit | Licence | Why |
|---|---|---|---|
| `cloudscape-demos` | `cloudscape-design/demos` @ `f206c5f6` | MIT-0 | Table with property filter, split panel, status indicators |
| `aria-practices` | `w3c/aria-practices` @ `0f765e4d` (sparse: `content/patterns`) | W3C Software and Document License | APG patterns: grid, tabs, menu button, dialog, combobox |
| `radix-colors` | `radix-ui/colors` @ `dbdb8547` | MIT | Colour-scale source for the recommended token system |
| `sarif-web-component` | `microsoft/sarif-web-component` @ `e02776b2` | MIT | SARIF result grouping and snippet-region rendering. It needs React 16, so it is reference only |

Remove them with `rm -rf .local/references`.

## 7. Not installed, and why

See `resource-catalogue.md` for the full list. In short:
- **21st.dev MCP:** needs an account and API key, the free tier allows 2 component copies a day, and components need Tailwind.
- **Mobbin and Refero MCP:** both are paid plans, even though the Cursor plugins are present.
- **Deque axe MCP:** paid.
- **Vercel `agent-skills`:** the repository has no LICENSE file, `web-design-guidelines` fetches remote rules at run time, and the `react-best-practices` frontmatter name does not match its folder.
- **Anthropic `frontend-design`:** Apache-2.0, but it pushes the expressive styling the user rejected.
- **Runtime UI assets (fonts, icons, colour scales):** deferred until a design direction is approved, so no unused code or assets ship.
