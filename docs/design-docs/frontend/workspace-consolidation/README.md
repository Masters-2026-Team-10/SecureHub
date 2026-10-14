# Workspace consolidation (11 October 2026)

Frontend-only refinement of the SecureHub workspace. Direction 2, login/brand, projects/navigation, and scan-setup work stay in place. Backend, APIs, database, authentication, scanner services, and infrastructure were not edited.

Inspected local Vite app: `frontend/web` (`npm run dev` on `http://127.0.0.1:5173`, `/api` proxied to the local stack). A screenshot of a stale row is not treated as proof of the server response.

## Canonical destinations

| Task | Destination | URL |
|---|---|---|
| Selected-project summary + scan history | Overview | `/projects/:id/overview` |
| Combined SAST/DAST form + saved configurations | Scans | `/projects/:id/scans` |
| Review queue | Findings | `/projects/:id/findings` |
| People you can see + your notification preferences | Settings | `/projects/:id/settings` · `?section=notifications` |
| Project directory | Projects | `/projects` |
| Security reference links | Knowledge Base | `/projects/:id/views/knowledge-base` |

The former Dashboard (`/`) is the selected project's Overview when that project is still accessible; otherwise Projects. It is not a cross-project aggregate.

Reports, AI Assistant, Insights, Policies, Integrations, and AI Guardrails stay as distinct workspace pages. Provider-selection controls are removed from this frontend. Sources is gone from visible navigation.

## Legacy redirects

| Old bookmark | Default |
|---|---|
| `/projects/:id/sources` | Scans. Ambiguous Sources links default here because repository actions were the primary Sources task. |
| `/projects/:id/sources?intent=documents` or `scope=documents` | Knowledge Base |
| `/projects/:id/views/scans` | `/projects/:id/scans` |
| `/projects/:id/views/findings` | `/projects/:id/findings` (keeps `finding`, `scan`, `type`, `sev`, `state`, `q`, `sort`) |
| `/projects/:id/views/settings` | `/projects/:id/settings` (keeps `section`; `tab=notifications` is accepted) |

## Frequency persistence

Saving frequency applies the PUT response to that profile in App state immediately, then refreshes. An older same-project profile GET cannot overwrite a newer mutation. “Frequency updated” is shown on the saved list, not the creation form.

If the write succeeds and the later GET disagrees, the UI keeps the write and explains the discrepancy. It does not hide that with a permanent optimistic value, and it does not change the backend.

## Global administration gaps (unchanged backend)

- There is no application-wide user directory. Users is “People in projects you can access”, built from `GET /api/v1/projects` plus each project's `/members`.
- The session has no general Admin role. Project Owner is not a global administrator. The platform-admin allowlist for global reference documents is not reused for membership.
- `PUT /api/v1/projects/{projectId}/members/{userId}` updates an existing membership only. It cannot add an absent member.
- Invitations can create accounts for unknown emails, so they are not used as a silent existing-user grant. Add to project is shown as unavailable.
- A user's popup is **Visible project access** — a partial view, not every membership they may have.
- Notification APIs are the current user in one project, not an admin console.
- Findings GET has no scan-type filter; type is derived from the matching scan's `targetType` or `semgrep`/`zap` aliases. Server severity is exact equality, so alias filtering stays client-side on the loaded page (max 100 findings, 100 scans).
- Security-document POST accepts `{title, url}` only. No upload, private-link, edit, or re-fetch endpoint.

## Provider selection

The Settings AI provider/model mutation UI is removed. This frontend does not PUT provider settings on mount or save. Read-only provenance on existing analyses may still show the provider/model that produced them. That is a UI change, not proof the backend is configured with exactly one provider.
