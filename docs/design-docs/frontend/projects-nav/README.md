# Projects and navigation refinement

Focused frontend change on 2026-10-11. Authentication, routes, project APIs, and session cookies are unchanged. No backend or infrastructure files were edited in this slice.

## What changed

- **Identity:** the top bar shows the signed-in `displayName` (here “Demo Owner”) with an email fallback. It no longer derives a name from the email prefix.
- **Context:** the combined “Owner Dashboard” chip is gone. The Projects page shows only the page title. Project-scoped pages show `project / page`. Project role is shown once per row as **Your access**.
- **Brand:** sidebar and login share the same shield/hub paths and palette. The collapsed rail (60 px) centres the mark and places **Expand navigation** in a separate row. Labels stay available through `aria-label` plus a hover/focus flyout; native `title` tooltips were removed.
- **Projects:** a `Project | Your access | Action` list replaces the cards. Invented Active pills, source counts, and the `▣` glyph are gone. Search, name/access sort, and client-side pages of 10 are stored in the URL.
- **Create:** one **New project** dialog. Name is trimmed and limited to 2–120 characters. Create success is separate from list refresh. Closing while a request is in flight does not claim cancellation.

## Registered-user picker — not implemented

Registered-user picker — not implemented. Read-only check of `routes.py`, `project_service.py`, `models.py`, and `security.py` on 11 October 2026: `POST /v1/projects` accepts `{name}` only; members/invitations are per-project; inviting an unknown email in database auth can create an account; there is no user directory. The dialog says “Member selection is not available in this version.” No `/users` call, no scraped memberships, no silent invitations.

| Endpoint | Capability |
|---|---|
| `POST /v1/projects` `{name}` | Creates a project; caller becomes Owner. No member array. |
| `GET /v1/projects/{id}/members` | That project’s members and invitations only. |
| `POST /v1/projects/{id}/invitations` `{email, role}` | Owner-only. In database auth an unknown email creates an account. |
| Application-wide user directory | **Not found.** |

## Before / after

| View | Before | After |
|---|---|---|
| Desktop 1440×900 | [projects-before-desktop.png](projects-before-desktop.png) | [projects-after-desktop.png](projects-after-desktop.png) |
| Collapsed rail | — | [projects-after-collapsed.png](projects-after-collapsed.png) |
| Create dialog | inline form | [projects-after-dialog.png](projects-after-dialog.png) |
| Mobile 390×844 | [projects-before-mobile.png](projects-before-mobile.png) | [projects-after-mobile.png](projects-after-mobile.png) |

## Checks

`format`, `format:check`, `lint`, `typecheck`, 31 unit tests, `build` from `frontend/web`. Production output remains static HTML/CSS/JS/WOFF2.

Bundle vs the previous login slice: CSS 37.97 → 40.31 kB (8.38 kB gzip); JS 299.34 → 305.84 kB (94.20 kB gzip).
