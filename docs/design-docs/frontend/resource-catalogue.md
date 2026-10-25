# SecureHub frontend resource catalogue

All facts were checked on **2026-10-10** against the npm registry, PyPI, GitHub repositories and licence files, and the vendors' own pricing and terms pages. Anything that could not be confirmed from a primary source is marked **UNVERIFIED**. Setup and removal steps are in `agent-tooling-setup.md`. Licence texts for deployed skills are in `third-party-notices.md`.

SecureHub's baseline for compatibility: React 18.3.1, Vite 6.4.3, TypeScript 5.6, React Router 7.18.4, Vitest 3.2.7 with jsdom 26, ESLint 9 with jsx-a11y, plain CSS with `src/styles/tokens.css`, no Tailwind, a static SPA calling a same-origin `/api`. Node 22.13 in CI and 26.10 locally.

## Status vocabulary

| Status | Meaning |
|---|---|
| **Installed and verified** | Present on disk or in the lockfile, and a command proved it works |
| **Configured and verified** | Configuration written and a live handshake succeeded; may still need a click in Cursor to enable |
| **Incorporated as reference** | Pinned copy or rule text available to agents and developers; never imported by the app |
| **Blocked** | Free terms confirmed, but a specific prerequisite is missing (named in the entry) |
| **Excluded** | Not used, with the reason |

## 1. Decision summary

The coherent foundation is **plain CSS tokens plus a small set of headless, permissively licensed libraries**, matching Direction 2 (Analyst Workbench) in `design-directions.md`. Development tooling is APM skills for agents, axe and Playwright for accessibility evidence, and the Chrome DevTools MCP for performance and Lighthouse traces. Runtime UI assets wait for direction approval, so no unused code or fonts ship.

### Free

| Resource | Tier | Status | Version | Destination |
|---|---|---|---|---|
| Microsoft APM | Free | Installed and verified | 0.33.0 | `~/.local/bin/apm` |
| SecureHub engineering standards (local skill) | Free | Installed and verified | repo | `.agents/.claude/.kiro/skills/securehub-engineering-standards` |
| Graphify skill and CLI | Free | Installed and verified | skill `6478eb71`, CLI 0.9.80 | `.agents/skills/graphify`, `~/.local/share/graphify-venv` |
| UI UX Pro Max skill (free edition) | Free | Installed and verified | v2.15.0 | `.agents/skills/ui-ux-pro-max` |
| web-quality-skills (4 skills) | Free | Installed and verified | `afa8da94` | `.agents/skills/{accessibility,performance,core-web-vitals,best-practices}` |
| Vercel Web Interface Guidelines | Free | Incorporated as reference (scoped rule) | `434b7f91` | `.cursor/rules/web-interface-guidelines.mdc` |
| axe-core | Free | Installed and verified | 4.14.0 | `frontend/web` devDependency |
| Playwright Test + Chromium | Free | Installed and verified | 1.64.0, `chromium-1248` | devDependency, `~/Library/Caches/ms-playwright` |
| @axe-core/playwright | Free | Installed and verified | 4.13.0 | devDependency |
| Chrome DevTools MCP | Free | Configured and verified | 1.10.1 | `.cursor/mcp.json` |
| Cloudscape demos | Free | Incorporated as reference | `f206c5f6` | `.local/references/cloudscape-demos` |
| W3C ARIA Authoring Practices | Free | Incorporated as reference | `0f765e4d` | `.local/references/aria-practices` |
| Radix Colors source | Free | Incorporated as reference | `dbdb8547` | `.local/references/radix-colors` |
| Microsoft sarif-web-component | Free | Incorporated as reference | `e02776b2` | `.local/references/sarif-web-component` |
| WCAG 2.2, OASIS SARIF 2.1.0, CVSS v4, CWE Top 25 | Free | Incorporated as reference (cited in `design-directions.md`) | — | — |
| Inter, JetBrains Mono (Fontsource) | Free | Blocked: direction approval | 5.3.0 | (future) `frontend/web` dependency |
| @radix-ui/colors | Free | Blocked: direction approval | 3.0.0 | (future) dependency |
| lucide-react | Free | Blocked: direction approval | 1.55.0 | (future) dependency |
| Radix Primitives or React Aria Components | Free | Blocked: direction approval and component need | 1.7.0 / 1.22.1 | (future) dependency |
| TanStack Table / Virtual | Free | Blocked: proven need (findings list size) | 9.2.8 / 3.14.14 | (future) dependency |
| Recharts | Free | Blocked: a chart backed by real API data | 3.10.1 | (future) dependency |
| Motion for React | Free | Excluded for now (CSS transitions suffice) | 14.1.0 | — |
| Accessibility Insights for Web, WAVE | Free | Recommended manual browser extensions; not installable from the repository | — | user browser |

### Freemium

| Resource | Status | Reason |
|---|---|---|
| 21st.dev marketplace and MCP | Blocked | Needs an account and API key; 2 copies a day; components require Tailwind |
| Chromatic | Excluded | Needs Storybook, which is deferred; screenshots of findings would leave your infrastructure |
| Deque axe DevTools extension (free tier) | Optional manual tool | Duplicates the automated axe checks |
| Mobbin, Refero | Blocked (paid prerequisite) | Cursor plugins are present but MCP access requires Pro/Team/Lifetime plans |
| Polypane | Optional | Paid after a 14-day trial; free through the GitHub Student Developer Pack (eligibility UNVERIFIED) |

### Paid

| Resource | Status | Reason |
|---|---|---|
| UI UX Pro Max Premium | Blocked | New subscriptions are paused at https://uupm.cc/premium |
| Deque axe MCP Server | Excluded | Requires a paid axe DevTools subscription, an API key and Docker |
| AG Grid Enterprise, Tailwind Plus, TailAdmin Pro | Excluded | Not needed; paid |

### Inspiration only (no code or assets copied)

SonarQube webapp (LGPL-3.0), DefectDojo (BSD-3-Clause), Dependency-Track (Apache-2.0, Vue 2), OWASP ZAP (Apache-2.0, Java Swing), Semgrep, GitHub code scanning, GitLab, Snyk (proprietary), Faraday (compiled bundle only), MDN HTTP Observatory (MPL-2.0), shadcn/ui blocks, Tremor, TailAdmin free, Carbon, Atlassian guidelines (licence-restricted, guidelines only).

## 2. Installed and configured resources

### Microsoft APM
- **Licence:** MIT. Microsoft trademark guidelines apply to the name.
- **Free limits:** none. A token is needed only for private packages.
- **Maintenance:** v0.33.0 released 2026-10-02; `main` active on 2026-10-06.
- **Compatibility:** macOS arm64 standalone binary. Deploys to all five targets in `apm.yml`.
- **Accessibility:** not applicable (CLI).
- **Dependency and performance impact:** none on the app; development machine only.
- **SecureHub use:** reproducible agent skills (`apm install --frozen`), lockfile integrity and hidden-Unicode scanning (`apm audit`).
- **Recommendation:** keep; pin the CLI version that wrote the lockfile.
- **Install:** installed and verified. 0.33.0 in `~/.local/bin`; `apm audit` reports no drift. Homebrew installation failed on a keg lock (details in the setup guide).

### Graphify
- **Licence:** Apache-2.0, with earlier contributions under MIT (NOTICE). Commercial use allowed with notices kept.
- **Free limits:** none. `graphify update` is AST-only with no LLM; semantic extraction needs your own LLM key and is not used.
- **Maintenance:** PyPI 0.9.84 on 2026-10-10. The repository pins skill commit `6478eb71`, matched by CLI 0.9.80.
- **Compatibility:** Python 3.10+; installed in its own virtual environment.
- **Dependency and performance impact:** none on the app. `graphify-out/` is gitignored.
- **SecureHub use:** the graph guidance in `AGENTS.md`. Build or update the graph after code changes and query it before broad searches.
- **Recommendation:** keep. Upgrade the skill pin and CLI together.
- **Install:** installed and verified. `graphify update .` after this task produced 3,599 nodes, 5,939 edges and 237 communities. SQL and Terraform extractors are not installed (optional extras).

### UI UX Pro Max (free edition)
- **Licence:** MIT ("Copyright (c) 2024 Next Level Builder"); text in `third-party-notices.md`.
- **Free vs premium (verified):**
  - The free GitHub skill contains the full SKILL.md, CSV data (styles, colours, typography, UX guidelines, charts, icons, motion, React performance, 22 stack files) and offline Python search scripts.
  - Premium adds brand and logo work, banners, slides, AI image generation, enterprise token setup, an API key and an MCP. New Premium subscriptions are **paused**; existing subscribers keep access until their period ends.
- **Maintenance:** v2.15.0 released 2026-08-13; commits on 2026-10-09. `skill.json` still says 2.13.0. The website's counts (57 styles, 8 stacks) do not match SKILL.md (79 styles, 22 stacks).
- **Compatibility:** Python 3 standard library, no network. The data often assumes Tailwind and Google Fonts; the scoped rule overrides those defaults.
- **Accessibility:** ranks accessibility first (4.5:1 contrast, keyboard, labels, visible focus). It suggests APCA in places; SecureHub uses WCAG 2.2 ratios.
- **SecureHub use:** quick searches for data-dense dashboard, table and chart guidance while implementing the chosen direction, e.g. `python3 .agents/skills/ui-ux-pro-max/scripts/search.py "security dashboard dense table" --domain style`.
- **Recommendation:** keep as advisory reference under the precedence rule.
- **Install:** installed and verified through APM at commit `a38d04c3`. The search script ran and returned a "Data-Dense Dashboard" recommendation.

### addyosmani/web-quality-skills
- **Licence:** MIT ("Copyright (c) 2026 Addy Osmani").
- **Free limits:** none.
- **Maintenance:** "Web Quality Skills v2", 2026-08-24.
- **Compatibility:** framework-neutral checklists; some Lighthouse guidance assumes a server you control. Cloud static-hosting notes are in `cloud-hosting.md`.
- **Accessibility:** the `accessibility` skill targets WCAG 2.2.
- **SecureHub use:** review checklists for accessibility, performance, Core Web Vitals and best practices during redesign slices. The `seo` and `web-quality-audit` skills were not installed (the authenticated app has no SEO surface; the audit skill duplicates the other four).
- **Recommendation:** keep.
- **Install:** installed and verified; four skills deployed and listed in the lockfile.

### Vercel Web Interface Guidelines
- **Licence:** MIT ("Copyright (c) 2025 Vercel Labs"); appended to the rule.
- **Maintenance:** commit `434b7f91`, 2026-10-05.
- **Accessibility:** strong on APG patterns, focus-visible, targets and reduced motion. It prefers APCA, which SecureHub overrides with WCAG 2.2.
- **SecureHub use:** a scoped Cursor rule that applies only to `frontend/web/src/**` and `index.html`.
- **Recommendation:** keep. The upstream `install.sh` writes to user-scope `~/.cursor/commands`, so it was not used.
- **Install:** incorporated as reference, verbatim at the pinned commit.

### axe-core, Playwright, @axe-core/playwright
- **Licences:** axe-core and @axe-core/playwright are MPL-2.0 (no obligation for unmodified use); Playwright is Apache-2.0.
- **Maintenance:** axe-core 4.14.0 (2026-10-05), @axe-core/playwright 4.13.0 (2026-08-11), Playwright 1.64.0 (2026-10-07).
- **Compatibility:** Vitest 3.2 with jsdom; colour contrast, target size and similar layout rules do not work in jsdom, so those run in Playwright.
- **Dependency and performance impact:** dev-only, verified absent from `dist/`. Chromium is a few hundred MB in the user cache.
- **SecureHub use:**
  - `tests/unit/Accessibility.test.tsx` runs in `npm test` and covers sign-in, navigation and findings.
  - `npm run test:e2e` runs a real-browser axe pass and overflow check at 1440×900 and 390×844 against the local stack.
- **Recommendation:** keep. `@chialab/vitest-axe` 0.19.2 is a possible matcher but adds nothing the helper does not do. `vitest-axe` is unmaintained, and `jest-axe` pins axe 4.12.1.
- **Install:** installed and verified. Unit tests pass. The e2e run records the baseline failures in `design-directions.md`.
- **Related advisory:** `npm audit` reports a critical `tinypool` and a moderate `@vitest/mocker` advisory in the existing Vitest 3 toolchain (dev-only). The fix is a breaking upgrade to Vitest 5, so it was not changed here.

### Chrome DevTools MCP
- **Licence:** Apache-2.0. Free, no account.
- **Maintenance:** 1.10.1 (2026-09-23); commits on 2026-10-09.
- **Privacy:** Google usage statistics are on by default; disabled here with a flag and an environment variable. `--isolated` uses a temporary Chrome profile.
- **SecureHub use:** Lighthouse accessibility and best-practice audits, performance traces with Core Web Vitals insights, and network and console inspection of the local SPA. Cursor's built-in browser covers page navigation and screenshots.
- **Recommendation:** keep, pinned.
- **Install:** configured and verified by a stdio handshake (30 tools). Enable it once in Cursor's MCP settings.

## 3. Runtime candidates for the recommended direction

These are free and compatible, but they are **not installed** because the user has not approved a direction yet, and the engineering standards forbid unused dependencies. Each becomes "installed and verified" in the first implementation slice.

| Resource | Licence | Maintenance | React 18 / Vite | Accessibility notes | Bundle impact | SecureHub use |
|---|---|---|---|---|---|---|
| `@fontsource-variable/inter` 5.3.0 | OFL-1.1 | 2026-07-19 | Yes; Vite hashes `.woff2` into `dist/assets` | Tall x-height; `zero` and `ss02` help with hashes. Digits are proportional, so set `tabular-nums` in tables | about 48 KB Latin variable | UI text |
| `@fontsource-variable/jetbrains-mono` 5.3.0 | OFL-1.1 | v2.304 | Yes | Disable ligatures on code evidence | about 40 KB | Code, paths, hashes, CWE IDs |
| `@radix-ui/colors` 3.0.0 | MIT | 2023-10-02, stable | Plain CSS | Steps 11 and 12 are designed for text; every pair must still be checked against WCAG 2.2 ratios | Import only the scales used | Neutral, accent and severity scales mapped to roles in `tokens.css` |
| `lucide-react` 1.55.0 | ISC (Feather-derived icons keep MIT attribution in its LICENSE) | 2026-10-10 | Peer React 16.5–19; tree-shakes | `aria-hidden` next to text; label icon-only buttons | Per-icon | Navigation, status and scanner glyphs (shield, scan, radar, bug, globe, file-code) |
| `radix-ui` 1.7.0 or `react-aria-components` 1.22.1 | MIT / Apache-2.0 | 2026-10-05 / 2026-10-09 | Peer includes React 18 | Handle focus traps, keyboard and ARIA states; labels and contrast stay ours | Per primitive (Radix dialog about 13 KB) | Dialogs (dismiss with reason), menus (triage), tabs (finding detail), comboboxes (filters) |
| `@tanstack/react-table` 9.2.8, `@tanstack/react-virtual` 3.14.14 | MIT | 2026-10-08 / 2026-10-09 | React 18+, Node 20+ at build | Headless; we provide table semantics, `aria-sort` and row counts | about 34 KB / 8 KB | Findings list only if real data volume needs sorting or virtualisation. v8→v9 breaking changes are UNVERIFIED |
| `recharts` 3.10.1 | MIT | 2026-07-25 | Yes | `accessibilityLayer` on by default; still needs a table alternative | about 163 KB (lazy-load) | Trend charts only once the API supplies real time-series data |

Alternatives kept for Directions 1 and 3:
- IBM Plex Sans and Mono via Fontsource 5.3.0 (OFL-1.1 with Reserved Font Name "Plex"; its digits are tabular by default, with no `tnum` feature).
- Public Sans and Source Code Pro (OFL-1.1).
- `@carbon/icons-react` 11.90.0 (Apache-2.0, keep NOTICE).
- `@phosphor-icons/react` 2.1.10 (MIT).
- Tabler 3.49.0 (MIT).
- Atkinson Hyperlegible Next (OFL-1.1), as a high-legibility option.

**Motion guidance (verified).**
- Install with `npm install motion` and import from `motion/react` (v14.1.0, MIT; `framer-motion` is the same code).
- Its official docs give about 34 KB for the full `motion` component, or about 4.6 KB with `LazyMotion` plus lazy-loaded feature packs. `<MotionConfig reducedMotion="user">` disables transform and layout animation for users who ask.
- SecureHub's directions need only 120–200 ms state transitions, which CSS handles with `prefers-reduced-motion`. Revisit Motion only for layout animation CSS cannot express.

## 4. Reference-only resources

| Resource | Licence | Why reference only | What to take |
|---|---|---|---|
| Cloudscape components and demos | Apache-2.0 / MIT-0 | Heavy (about 455 KB est.), AWS look, its own global CSS | Property filter, split panel, status indicators, help panel |
| WAI-ARIA APG | W3C Software and Document License | Pattern guidance | Tabs, grid, menu button, disclosure, dialog |
| sarif-web-component | MIT | Peer React ^16.8 only; old mobx and highlight.js | Group by rule then file; snippet with region highlight |
| OASIS SARIF 2.1.0 | OASIS | Data standard | `level`, `region`, `codeFlows`, `partialFingerprints`, `baselineState`, `suppressions` |
| CVSS v4 (FIRST) | Free with attribution | Calculator is Vue 3 | Always show the vector next to any score; credit FIRST |
| CWE Top 25 (2025) | CWE terms (keep MITRE notice) | Category labels, not severity | Weakness tags |
| SonarQube webapp | LGPL-3.0 | Copying code brings obligations | Facet sidebar, inline issue in source, "Where / Why / How to fix" |
| DefectDojo | BSD-3-Clause | Django templates | Reimport semantics, sticky triage, risk acceptance with expiry |
| Semgrep, GitHub, GitLab, Snyk | Proprietary docs | Inspiration only | Provisional AI triage needing human confirmation; dismiss reasons; two severity axes |
| OWASP ZAP | Apache-2.0 | Java Swing; HUD unmaintained | Risk separated from confidence; request/response evidence |
| MDN HTTP Observatory | MPL-2.0 | Different product | Per-test pass/fail for header findings |
| shadcn/ui blocks, Tremor, TailAdmin free, Horizon UI | MIT / Apache-2.0 | Require Tailwind; TailAdmin and Horizon target React 19; Horizon uses CRA | Layout ideas only |
| Carbon, Primer, PatternFly, Fluent 2 | Apache-2.0 / MIT | Adopting one would replace the token system | Table density and shell patterns |
| Anthropic `frontend-design` skill | Apache-2.0 | Encourages bold, expressive styling the user rejected | Not installed |
| Design Tokens format 2025.10, Style Dictionary 5.6.0 | W3C CG report / Apache-2.0 | Only worth it with multiple themes or platforms | Possible future token pipeline |

## 5. Exclusions and blockers

| Resource | Decision | Specific reason |
|---|---|---|
| 21st.dev | Blocked | Account plus API key required; free tier is 2 component copies a day; components are React + Tailwind + shadcn. Terms (updated 2026-07-20) forbid scraping and AI training and require a visible link-back when redistributing. Per-component licences vary ("most" MIT), so each must be checked |
| shadcn/ui and its MCP | Excluded | Requires Tailwind and `components.json`; new components target React 19 without `forwardRef` |
| Vercel `agent-skills` | Excluded | No LICENSE file (MIT only by README and some frontmatter); `web-design-guidelines` fetches remote rules at run time; `react-best-practices` frontmatter name does not match its folder, which Cursor requires |
| Playwright MCP, a11y-mcp, pa11y | Excluded | Redundant with Cursor's browser, Chrome DevTools MCP and the axe tests |
| Lighthouse CI | Deferred | Last release 2025-06-25; Chrome DevTools MCP covers ad-hoc audits. If adopted, use `staticDistDir` and filesystem storage, never public temporary storage |
| Storybook 10 + a11y addon | Deferred | About 22 MB plus a second build; worth it only once a shared component set exists |
| `apca-w3` | Excluded | Restrictive licence with audit rights; not normative in WCAG 2.2 |
| Atlassian Design System | Excluded | Licence limits use to Atlassian add-ons |
| Mantine 9 | Excluded | Requires React ^19.2 (8.3.18 is the last React 18 line) |
| `@carbon/react` | Excluded | Requires Sass and runs IBM telemetry on install in CI |
| Fluent UI v9 | Excluded | CSS-in-JS runtime (Griffel) |
| AG Grid Community | Excluded | Heavy for current needs; Enterprise features are paid |
| Remix Icon | Excluded | Licence changed in January 2026 to a custom licence, while npm still says Apache-2.0 |
| Storyset | Excluded | Free use requires visible attribution |
| unDraw | Excluded for now | The summary discourages in-app use; recheck before use in empty states |
| Simple Icons | Deferred | No Slack, AWS or Azure marks; trademarks are not covered by CC0. Use only for integrations that really exist |
| Unsplash, Pexels, Openverse, Wikimedia | Excluded | Decorative photography conflicts with the imagery policy |
| `geist` npm package | Excluded | Peer `next >=13.2`; use `@fontsource-variable/geist` if Geist is ever chosen |
| `@axe-core/react` | Excluded | Reported unsupported on React 18+ (UNVERIFIED) |
| Mobbin and Refero MCP | Blocked | Paid plans required for MCP; the plugins need your account sign-in |
| Deque axe MCP | Excluded | Paid |
| UI UX Pro Max Premium | Blocked | Subscriptions paused |
| Facebook video references | Blocked | Not accessible without a logged-in Facebook session |

## 6. Static output check

`npm run build` on 2026-10-10 produced `dist/index.html`, `dist/assets/index-*.js` (274.83 kB), `dist/assets/AIAssistantPage-*.js` (5.59 kB), `dist/assets/index-*.css` (46.74 kB) and `dist/securehub-security-hero.png`. No source maps. A search of `dist/` for `playwright`, `axe-core`, `ui-ux-pro-max`, `graphify`, `.agents` and `chrome-devtools` returned no matches.
