# SecureHub frontend design directions

Status: proposal for decision. Nothing here is implemented yet; the current UI is the committed baseline (see `design-revert-2026-10-10.md`). Pick one direction before the next implementation task. Companion notes: `product-understanding.md`, `screen-action-api-map.md`, `wireframes/index.html`, `usability-walkthrough.md`, `resource-catalogue.md`, `agent-tooling-setup.md`, `cloud-hosting.md`.

Open the linked prototype: [`wireframes/index.html`](wireframes/index.html) (hash journey, labelled sample data). Every data-backed control maps to `screen-action-api-map.md`.

## Shared ground rules (all directions)

These come from the product facts in `product-understanding.md` and apply whichever direction is chosen.

**Truthful data.** Show only what the API returns. No invented risk scores, trends or percentages. Scans report status, not progress, so a running scan shows "Running · started 4 min ago" and never a progress bar. Queued scans show their age, so stale queues are visible.

**Severity and status are never colour-only.** Every badge has an icon shape, a text label and colour, and keeps working in greyscale and forced-colours mode.

| Normalised severity | Shape | Scanner-native values shown secondarily |
|---|---|---|
| Critical | filled octagon | `CRITICAL` |
| High | filled triangle | ZAP `HIGH`, Semgrep `ERROR` |
| Medium | filled diamond | ZAP `MEDIUM`, Semgrep `WARNING` |
| Low | outlined circle | ZAP `LOW` |
| Info | outlined square | ZAP `INFORMATIONAL`, Semgrep `INFO` |

| Scan status | Icon | Text |
|---|---|---|
| QUEUED | clock | "Queued · 2 h" |
| RUNNING | static activity glyph, plus an optional indeterminate bar that stops under reduced motion | "Running · 4 min" |
| SUCCEEDED | check | "Completed" |
| INCOMPLETE | half-filled circle | "Incomplete: see details" |
| FAILED | cross | "Failed: see error" |
| CANCELLED | slash | "Cancelled" (rendered only if the backend reports it; there is no cancel action) |

**Project context everywhere.** The project name, the user's role (Owner, Editor or Viewer) and the active source stay visible in the header on every project-scoped page.

**Actions follow role.** Viewers see read-only states with a reason ("Editors and Owners can change review state"). The backend remains authoritative, and a 403 shows an inline permission state rather than a generic error.

**AI is advisory and labelled.** Every answer shows its provider and model (for example `demo · deterministic-v1`), the label "Advisory: does not change findings", and "Context findings (n)". They are not called "citations", because the backend attaches every supplied finding. There is a copy action. There is no streaming, no regenerate, no autonomy and no tool use, and AI text and scanner evidence render as plain text.

**Extensible scanner IA.** Scan types come from `GET /scan-types`. Unconfigured types show "Not configured: an Owner can enable it in Settings" and cannot be launched. Unregistered future scanners (SCA, IaC, secrets) are not shown. SAST/DAST correlation, PDF reports and email delivery are not shown as available.

**Required states on every data view.** Each view needs:
- loading: a skeleton with fixed dimensions;
- empty: with a next action, such as "Add a source" or "Run a first scan";
- error: a message, a retry button and the request correlation ID;
- permission-limited;
- offline: the existing connectivity banner;
- first-run: no projects or sources yet.

**Accessibility (target WCAG 2.2 AA).**
- Visible 2 px focus ring with 3:1 contrast.
- Skip link.
- Landmarks.
- Keyboard paths: Ctrl/⌘+K for search; `j`/`k` for the list cursor, offered as an optional shortcut with discoverable help; Enter to open detail; Escape to close; focus returns to the row.
- Drawers trap focus only while modal.
- Target size at least 24 px.
- Text resizes to 200%.
- Theme follows `prefers-color-scheme`, with an optional stored preference (non-sensitive, `localStorage`).

**Motion.**
- CSS only.
- 120–200 ms ease-out on opacity and transform, used only for drawers, menus and toasts.
- No looping decoration.
- `prefers-reduced-motion: reduce` removes transforms and keeps instant state changes.
- No motion library is needed. The `motion` package stays reference-only unless a later measured need appears.

**Responsive breakpoints.**

| Width | Layout |
|---|---|
| 1280 px and above | List and detail side by side |
| 768–1279 px | Detail opens as a right-hand drawer that leaves the list visible |
| Below 768 px | Single column. Detail is a full-screen sheet with a prominent Close. Tables collapse to stacked rows (severity, title, location, state). Search becomes a button that opens a full-width field. The dashboard must not overflow horizontally, which fixes the existing 390 px bug |

**Imagery.**
- No decorative images in operational screens: dashboards, tables, evidence and forms.
- The login page may have one quiet brand panel.
- Empty states may use one small line illustration from a licence-verified set, marked `alt=""` when decorative.
- All assets are self-hosted.

**Engineering constraints.**
- Keep plain CSS and extend `src/styles/tokens.css`.
- Keep one API client, one route table and no global store.
- Any new runtime dependency must justify its size in the implementation PR.
- Frontend only. If an interaction needs a new endpoint, record it and ship a supported alternative.

## Navigation map (all directions)

Existing routes in `src/routes.ts` stay. Grouping and chrome change; destinations do not.

```text
Sign in (/login)
  └─ GET /auth/config, POST /auth/login
     └─ last project or /
Dashboard (/)
  ├─ Projects (/projects) → create POST /projects
  ├─ Project tabs /projects/:id/{overview,sources,scans,findings,settings}
  └─ Workspace /projects/:id/views/{scans,findings,integrations,reports,insights,knowledge-base,ai-assistant,ai-guardrails,settings}
Findings deep link: ?scan=&finding=  (add ?state=&q=&sort= in implementation)
Scan drawer: ?scanDetail=
```

| User is… | Visible next step |
|---|---|
| First visit, no projects | Create project |
| Project, no sources | Add a public GitHub repo or authorized site |
| Sources, no profiles | Configure SAST or DAST |
| Profile saved | Run scan (Editor/Owner) |
| QUEUED / RUNNING | Stay on Scans; status + age; no Cancel |
| SUCCEEDED with findings | Review queue (Needs review) |
| FAILED | Read `failureReason`; configure another run |
| Viewer | Same reads; mutations disabled with a reason |

Direction 3 *relabels* the same routes as Set up / Scan / Review / Report. It does not invent pages. Advanced items stay in overflow, still those routes.

## Usability rules applied to every direction

Evaluated as: can the user see context, find the next action, finish, and recover?

- **Complete journeys.** Sign-in → project → source → scan → monitor → filter → evidence → triage/AI → back. Prerequisites and roles labelled. Every screen has a primary action and a back/close.
- **Clear navigation.** Plain-language labels, visible active state, project name + role always shown. Icons never stand alone. Scanner types from `GET /scan-types` only.
- **Focused screens.** Title, summary, one primary action. Advanced schedule fields progressive. Errors beside fields. Safe input kept. Run/save disable while in flight.
- **Readable findings.** Severity shape + text + scanner-native value. Full path in `title` if truncated. Empty project ≠ no matches ≠ scan with zero findings. Opening detail preserves filters (implementation: query string).
- **Predictable URL state.** React Router only. Share `?finding=`. Do not put tokens, passwords, or evidence bodies in storage or URLs.
- **Honest feedback.** Real statuses. No percents. Retry on GET failure. 403 with the server sentence. Session expiry returns to login with `next`.
- **Responsive / accessible.** Keyboard, 390 px, visible focus, 14 px minimum (16 px in Direction 3), skip link, reduced motion.
- **Smooth transitions.** CSS 120–200 ms on drawers only. No blocking animation.

First-time user: checklist (borrow Direction 3). Returning analyst: dashboard review queue and ⌘K.

## Unsupported actions (all directions)

Do not render these as working: Cancel scan, False positive state, comment thread, SSO, signup, CSV/PDF/email, auto-retest, SAST/DAST correlation, unregistered scanners, progress bars, invented risk scores.

Frontend alternatives: status + age; Accept / Needs review; POST-comment-without-list only if a later slice wants it; JSON export; “Configure a verification scan” navigation; `limit=100` plus a cap notice.

## Baseline audit the redesign must close

Recorded 2026-10-10 with Playwright 1.64 and `@axe-core/playwright` 4.13 against the local stack (desktop 1440×900, mobile 390×844). These are pre-existing on `origin/master` `7dcaffc` (frontend identical to `20cfb06`); the unit axe suite in jsdom cannot see them because it disables layout rules.

| Issue | Evidence | Required fix |
|---|---|---|
| Muted greys `#7a899d` and `#8c9aab` fail WCAG 2.2 AA | 2.86–3.9:1 on light surfaces | Secondary text and captions must reach 4.5:1 (or 3:1 if they are large text) |
| Accent `#0875ed` on light backgrounds | 4.0–4.3:1 | Accent text and links must reach 4.5:1; keep a separate fill token if needed |
| `.status.succeeded` badge | 4.19:1 | Status fills and text must each meet 4.5:1 (or 3:1 for large UI components that are not text) |
| Medium severity badge | 4.42:1 | Same as above; never rely on colour alone |
| Body and chrome text at 9–11 px | `layout.css`, `components.css`, `workspace.css` | Minimum 14 px UI / 12 px mono; 16 px base in Direction 3 |
| `.bell` hit target 24×19 px | 2 `target-size` violations on mobile | 24×24 px minimum (WCAG 2.5.8), 44×44 px preferred |
| Horizontal overflow | Dashboard +242 px at 390 px viewport (scan table `min-width` expands its grid parent) | Stacked rows below 768 px; tables may scroll internally, the page must not |

Axe `color-contrast` counts on the demo data: sign-in 2; dashboard 20; findings 86 (desktop); scans 15 desktop / 12 mobile. Implementation slices must drive these to zero on the same routes. `npm run test:e2e` is the check; it is not in CI until those failures are gone.

---

## Direction 1: Operations Console

Neutral and structured, in the style of IBM Carbon and AWS Cloudscape. It optimises for predictability and for scanning across many projects.

- **Typography:** IBM Plex Sans (UI) and IBM Plex Mono (code and evidence). Base size 14 px, headings 16/20/24 px. Plex Sans has no `tnum` OpenType feature; its digits are already fixed-width (600 units), so tables align without `font-variant-numeric`. Plex Mono is monospaced.
- **Colour:** cool greys with a single accent, IBM-style blue `#0f62fe` (light) and `#78a9ff` (dark). Severity uses a red/orange/yellow/blue/grey ramp with shapes.
- **Navigation:** a fixed left navigation with the existing five groups (Projects & sources, Operations, Governance, Intelligence, Administration), a project switcher at the top of the navigation and breadcrumbs in the header.
- **Table density:** compact (32 px rows) by default, with a "comfortable" toggle (40 px). Sticky header and first column.
- **Icons:** Carbon icons (Apache-2.0) at 16 and 20 px.
- **Effect on analysts:** familiar to enterprise users. High information density. Feels institutional and less distinctive. Plex needs four weights to look right (about 120 KB as WOFF2).

```text
Dashboard                                            Findings + evidence
┌ nav ─────┬ Project: Payroll ▾  Owner   ⌕ Search ┐ ┌ nav ┬ Findings (37)  Filters: Sev▾ State▾ Scanner▾ ┐
│ Projects │ Needs review 25 │ Running 1 │ Failed 1│ │     │ ▲ High  SQL injection   app/db.py:41  New   │
│ Sources  ├─────────────────┴───────────┴─────────┤ │     │ ◆ Med   Missing CSP     /login        New ◀ │
│ Scans    │ Recent scans (table)                  │ │     ├──────────────── detail ────────────────┤
│ Findings │ Next actions (list)                   │ │     │ Evidence (mono) │ Identifiers │ Triage │
│ …        │ Source coverage (table)               │ │     │ AI advisory (collapsed)                │
└──────────┴───────────────────────────────────────┘ └─────┴────────────────────────────────────────┘
```

## Direction 2: Analyst Workbench (recommended)

Keyboard-first and calm. It treats the finding as the unit of work, in the style of GitHub code scanning, Linear and Semgrep triage views.

- **Typography:** Inter (UI, variable) and JetBrains Mono (paths, rules, evidence). Base size 14 px, line height 1.45, headings 15/18/22 px semibold. Two self-hosted variable WOFF2 files, Latin subset. Inter's default digits are proportional; set `font-variant-numeric: tabular-nums` on tables and count columns (`tnum` is present). Disable JetBrains Mono ligatures on code evidence.
- **Colour:** Radix Colors scales in plain CSS custom properties: `slate` for neutrals, `indigo` for the accent, and `red`/`orange`/`amber`/`blue`/`slate` for severity. The 12-step scales map cleanly onto roles:

| Role | Light | Dark |
|---|---|---|
| App background | slate 1 | slate 1 (dark) |
| Surface / raised | slate 2 / white | slate 2 / slate 3 |
| Border subtle / strong | slate 6 / slate 8 | same steps |
| Text secondary / primary | slate 11 / slate 12 | same steps |
| Accent fill / hover / text | indigo 9 / 10 / 11 | same steps |
| Severity critical (badge bg / text) | red 3 / red 11 | same steps |
| Focus ring | indigo 8, 2 px outer | same |

  Steps 11 and 12 are designed for accessible text on steps 1–2 in both themes. Each pair still needs a contrast check in tests.
- **Navigation:**
  - A collapsible left rail. Expanded it shows labels; collapsed it shows icons with a tooltip and `aria-label`. The task groups are kept.
  - A header with the project switcher, role chip, global search (Ctrl/⌘+K, grouped results: projects, scans, findings) and the notifications bell.
  - On mobile, navigation becomes a sheet.
- **Table density:** 36 px rows. Severity shape and label in the first column, a monospace location column, review-state chips and relative times with an absolute `title`. Sticky filter bar with chips that show the active filters in text ("Severity: High, Critical ×").
- **Icons:** Lucide (ISC), 16 px in tables and 20 px in the navigation, always paired with text or an `aria-label`.
- **Effect on analysts:**
  - fastest triage loop (list → evidence → decide → next) without losing list context;
  - the scanner-native severity is visible but normalised;
  - AI sits beside the evidence rather than in a separate chat, so its advice is always read next to the source.
  - Risk: more custom work than adopting a full design system.

```text
Dashboard (≥1280)
┌ rail ┬ Payroll portal ▾  Editor   [⌕ Search  ⌘K]                         🔔 ┐
│ ⌂    │ Needs your review           Scans                    Sources         │
│ ▣    │ ▲ 4 High  ◆ 12 Med  ○ 9 Low  ● Running 1 · 4 min    2 repos · 1 site │
│ ⌘    │ [Review queue →]            ✕ Failed 1 · see error   [Add source]    │
│ ▷    ├──────────────────────────────────────────────────────────────────────┤
│ ◇    │ Next actions (derived from real state, max 5)                        │
│ …    │ • Review 4 High findings from SAST scan #a1b2 (2 h ago)              │
│      │ • ZAP scan failed: target unreachable  [Open scan]                   │
│      ├──────────────────────────────────────────────────────────────────────┤
│      │ Recent scans (table: type, target, status+icon, started, findings)   │
└──────┴──────────────────────────────────────────────────────────────────────┘

Findings + evidence (≥1280)
┌ rail ┬ Findings · Payroll  [Sev: High ×][State: New ×] Sort: Severity ▾  37 ┐
│      │ ▲ High  SQL injection       app/db.py:41      New      2h │ ▲ High · Semgrep ERROR
│      │▶◆ Med   Missing CSP header  https://…/login   New      2h │ Missing CSP header
│      │ ◆ Med   Cookie w/o Secure   https://…/        To fix   1d │ Rule zap-10038 · CWE-693
│      │ ○ Low   …                                                 │ ── Evidence (plain text, mono)
│      │                                                           │ GET /login → 200, no CSP …
│      │                                                           │ ── Decision [Needs review][To fix][Accept]
│      │                                                           │ ── AI advisory · groq/llama… ▸
│      │                                                           │    Advisory only · 3 context findings
└──────┴───────────────────────────────────────────────────────────┴──────────────
```

Triage buttons are the three `FindingUpdateIn` states only. Comment counts are omitted because there is no GET comments API. Linked sequence: [`wireframes/index.html#signin`](wireframes/index.html#signin) through `#evidence`.

## Direction 3: Guided Assurance

Spacious and task-led, in the style of government design systems. It optimises for first-time and occasional users such as students, assessors and project leads.

- **Typography:** Public Sans (UI, OFL, has `tnum`) and Source Code Pro (code). Base size 16 px, headings 18/22/28 px. Source Code Pro is monospaced; Public Sans needs `tabular-nums` on tables.
- **Colour:** warm neutral surfaces with a teal accent, and very high contrast severity (white text on solid fills, plus shape).
- **Navigation:** top navigation with four journey tabs (Set up, Scan, Review, Report) and project context on the left of the header. Advanced pages (Guardrails, Knowledge Base, Policies) sit in an overflow menu.
- **Table density:** comfortable (48 px rows), with step-by-step wizards for adding a source and configuring a scan, and inline explanations.
- **Icons:** Phosphor (MIT), regular weight, at 20 and 24 px.
- **Effect on analysts:** easiest to learn and best for demonstrations. Slower for daily triage. Fewer findings fit on screen, and power users need more clicks.

```text
Dashboard                                   Findings
┌ SecureHub  Payroll ▾ │ Set up  Scan  Review  Report │ ⌕ ┐  ┌ Review › Findings (37)                    ┐
│ Step 1 ✓ Source added   Step 2 ✓ Scan run          │  │ Filter panel (left) │ Card list, 1/row     │
│ Step 3 ● Review 25 findings  [Start review]        │  │                     │ ▲ HIGH SQL injection │
│ Latest scan: Completed 2 h ago · 37 findings       │  │                     │  app/db.py:41 [Open] │
└────────────────────────────────────────────────────┘  └─────────────────────┴──────────────────────┘
```

---

## Recommendation

**Choose Direction 2, Analyst Workbench.** Rationale:

1. SecureHub's core value is the triage loop: evidence, decision, AI explanation, back to evidence. A persistent list and detail split serves that loop best and fixes the current drawer losing list context.
2. It needs no styling framework: Radix Colors ships plain CSS variables, Inter and JetBrains Mono are self-hostable variable fonts, and Lucide icons tree-shake per icon. That fits the engineering skill's constraints.
3. Light and dark themes come almost for free from paired Radix scales, with documented accessible text steps.
4. It scales to new scanners, because the normalised severity column plus the scanner-native label works for any registry entry.

Directions 1 and 3 stay as references. Borrow Direction 1's compact/comfortable density toggle, and Direction 3's first-run checklist for projects with no sources or scans.

## Implementation slices (after approval)

1. Tokens and themes in `tokens.css`, with the fonts and icons wired in. No layout change. Add an automated contrast test over the token pairs.
2. Shell: rail, header with project context and role chip, mobile sheet, search grouping.
3. Findings list and detail split, keyboard cursor, URL-synced selection (`?finding=`), and the evidence and AI advisory panel.
4. Dashboard from real counts, with next actions derived from state and the 390 px overflow fix.
5. Scans (status vocabulary, queue age, unconfigured scanner states), then the remaining pages.
6. Visual regression and axe checks for each slice (see `resource-catalogue.md`).
