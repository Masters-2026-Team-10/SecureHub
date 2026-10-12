# Usability walkthrough (proposal stage)

Checked 2026-10-10, rechecked after rebase onto `origin/master` `7dcaffc`. This is an expert task walkthrough, **not** representative-user testing. No people outside this review participated. The Direction 2 visual trial was reverted; scenarios below describe the restored baseline UI, not that trial.

Two surfaces:

1. Restored working-tree UI at `http://127.0.0.1:5173` (Vite; `/api` proxied to the local stack). This is the reverted source.
2. Navigable prototype at [`wireframes/index.html`](wireframes/index.html).

`http://localhost:8080` is the **previously built web image**. On 2026-10-10 it still served the rejected redesign (theme toggle, highlight carousel, assistant dock). That image was not rebuilt; this task does not deploy. Treat 8080 as stale until `web` is rebuilt from the reverted tree.

Repeat these scenarios on the redesigned UI after a direction is approved.

Credentials used on the live stack: seeded `owner@demo.local` with `LOCAL_DEMO_PASSWORD` from the local `.env` (not recorded here).

## Scenarios

### S1 — Start a scan

| | Prototype | Restored app |
|---|---|---|
| Expected | Sign in → project → source exists or add one → Scans → save profile → Run → status QUEUED/RUNNING with age. Run disabled while POST is in flight. Viewer cannot run. | Editor/Owner can run a profile. Message “Scan queued.” Polling starts. |
| Observed | Journey `#signin` → `#sources` → `#scans` shows the composed calls and no Cancel. Double-submit is called out. | Sign-in works. Overview “Configure a scan” opens the Scans tab. Scan type is a dropdown; one form saves source + schedule. Run now disables only that row while the POST is in flight. Unconfigured types stay disabled. |
| Friction | — | Sources is no longer a required detour. GitHub account discovery is still unavailable. |
| Later work | Keep the profile form values on 403/400. | Same |

### S2 — Find a high-severity result

| | Prototype | Restored app |
|---|---|---|
| Expected | Findings list shows shape + “High · Semgrep ERROR” (or ZAP HIGH). Filter chips visible. Reset present. | List shows scanner-native severity (`ERROR`/`HIGH`) with colour. Sort by a shared rank exists. Review-state filters exist. No severity filter chips. |
| Observed | `#findings` uses normalised + native labels and named chips. | After login, findings are reachable from the sidebar. Severity is colour + raw scanner word. Colour contrast fails the baseline axe counts (see `design-directions.md`). Search is a small top-bar field. |
| Friction | Sample data is clearly labelled fiction. | High findings are easy to miss if they are not in the first 50 rows (silent `limit=50`). Mixed Semgrep/ZAP vocabularies. |
| Later work | Send `limit=100`; show a cap notice; add a severity filter that maps both vocabularies. | Same |

### S3 — Open evidence and return with filters intact

| | Prototype | Restored app |
|---|---|---|
| Expected | Open keeps `?state=&q=&finding=`. Back/close restores list position and focus. | `?finding=` is set. Filters are React state and **reset** if the user leaves Findings. Closing the drawer keeps you on Findings and removes `?finding=`. Escape closes. |
| Observed | `#evidence` ← link documents the proposed query string. | Drawer works. `?finding=` is shareable. Filter “Needs review” + local query are lost on navigating to Scans and back. List position is not restored. |
| Friction | — | The drawer covers the list, so context is lost (the Direction 2 split is meant to fix this). |
| Later work | URL-sync filters; split/sheet that does not unmount the list; restore focus to the row. | Same |

### S4 — Recover from a failed request

| | Prototype | Restored app |
|---|---|---|
| Expected | Distinct copy for 401, network, 403, scan FAILED, expired session. Retry does not invent success. Fields kept. | Login shows API detail. `ApiError` maps network/timeout/401/403. Project load failure is one banner for the whole `Promise.all`. Scan FAILED shows `failureReason` or a fallback sentence. Offline banner exists (`ConnectivityBanner`). |
| Observed | `#recovery` lists those states without a fake percent. | Sign-in with a wrong password keeps the fields and shows an error (verified). A single failing project GET blanks the workspace. Failed scans in history are readable. |
| Friction | — | One 403/5xx in the 16-call batch looks like a total outage. |
| Later work | Apply successful GETs even if one sibling fails; show which resource failed. | Same; frontend-only |

### S5 — Narrow screen and keyboard only

| | Prototype | Restored app |
|---|---|---|
| Expected | 390 px: stacked findings, sheet for detail, no page-level horizontal scroll. Tab order: skip → nav → title → filters → rows. Escape closes overlays. | Mobile nav sheet with focus trap and scroll lock (kept in the revert). Skip link present. Search stays a cramped field. Dashboard table still overflows +242 px at 390 px (pre-existing). Bell target 24×19 px. |
| Observed | `#narrow` is a 390 px stacked card. Keyboard notes are written next to the layout. | Keyboard: skip link, sidebar, search combobox (arrows/Enter/Escape/⌘K), finding drawer Escape. Contrast and 9–11 px chrome remain. |
| Friction | Prototype is a layout sketch, not a full focus-trap implementation. | Dashboard overflow and small type are the main blockers. |
| Later work | Stacked rows; 14 px minimum; 24×24 hit targets; contrast tokens. | Direction implementation |

## First-time vs returning

| User | Prototype | Restored app |
|---|---|---|
| First-time Owner, empty project | `#first-run` checklist with one next step each time | Empty sources/scans are pages with forms, not a single path. Easy to open Findings before any scan and see a blank list with no “run a first scan” cue. |
| Returning analyst | Dashboard “Needs your review” + review queue | Dashboard KPIs and “Configure a scan”. No persistent review queue that keeps filters. |

## Workflow tradeoffs (not click-count targets)

- Direction 2 adds a click to expand the rail when collapsed, and saves a click every time evidence is compared across rows (list stays).
- Direction 3 adds wizard steps for first-time success and slows daily triage (one card per finding).
- Direction 1 is fastest across many projects and feels heavier for a single-project student demo.

## Checks that are not user tests

`npm` format/lint/typecheck/test/build prove the reverted frontend still builds. They do not prove the design is usable. Axe e2e (`npm run test:e2e`) records the baseline contrast/overflow failures; it is not in CI.

## Gaps left for implementation

1. URL-synced finding filters and focus restore.
2. Findings `limit=100` + cap copy.
3. Role-gate “Explain with AI” (Viewer 403 today).
4. Disable Run while the 202 is in flight.
5. Partial success for the project GET batch.
6. Mobile dashboard overflow and type/contrast (Direction tokens).
7. Do not add comment threads, Cancel, or False positive until the API exists.
