# Design

## Context

See `proposal.md` for the user-facing problem and `specs/scan-configurations/spec.md` for the behavior contract. `scan_profiles.name` stores the configuration label. `repositories.name` is currently required, is populated from that same label at creation, and is used by scan history and finding summaries. The linked repository already stores its clone URL and default branch.

## Goals / Non-Goals

**Goals:**

- Keep the configuration label independent from the source identity.
- Make `repositories.name` a stable `owner/repository` label derived from the validated GitHub clone URL.
- Keep source labels consistent in configuration rows, scan history, and finding summaries.
- Preserve compatibility with clients that still send the existing repository `name` field during a rolling frontend/backend deployment.

**Non-Goals:**

- Add support for non-GitHub providers, private repositories, or SSH clone URLs.
- Add user-defined repository aliases or repository rename UI.
- Change the scan execution target, clone URL, selected branch, or authorization rules.

## Decisions

### Store the canonical source label in `repositories.name`

Derive `owner/repository` with the existing GitHub URL parser after URL validation, and persist it in the existing `repositories.name` column. Keep `clone_url` as the exact clone URL and `default_branch` as the selected branch. This lets all existing consumers use one canonical source label without parsing URLs independently.

Alternative considered: derive the source label in each frontend view. This would leave scan history and server-side finding summaries using the old configuration label and duplicate URL parsing across consumers.

### Treat incoming repository names as legacy compatibility input

Make the request's `name` field optional and ignore its value on repository creation; derive the persisted name on the server. The updated frontend omits the field. Older frontends may continue sending it during deployment, but it cannot override the source identity.

Alternative considered: remove the field immediately. Keeping it optional avoids rejecting requests from an older frontend during a rolling deployment.

### Backfill existing source names from stored URLs

Add a database migration that changes each existing supported GitHub repository name to the owner/repository path in its stored `clone_url`. The old values were created by the same form field as the profile name, so retaining them would preserve the confusing coupling in scan history and finding summaries.

Alternative considered: leave historical values untouched. That would make existing and newly created repositories display different naming rules across the app.

### Display target data independently from the configuration label

In the saved configuration list, use the linked repository's canonical name and default branch for SAST, and the target URL for DAST. Always render the source line when a source exists, even when its text happens to equal the configuration label.

The create/edit form's name field becomes `Configuration name`; changing it updates only `scan_profiles.name`. The existing branch control continues to update `repositories.default_branch`.

## Risks / Trade-offs

- **Existing repository aliases are replaced by URL-derived names** → The current create form uses one value for both names and has no separate alias field; document the display change in the change summary and test the migration against representative clone URLs.
- **Repository renames on GitHub can make a stored clone URL stale** → GitHub redirects old clone URLs; canonical metadata lookup is outside this change. The stored label remains a deterministic representation of the URL the user connected.
- **A rolling deployment may send legacy repository names** → Accept the old field as optional and ignore it server-side; derive the saved value from the validated URL.

## Migration Plan

1. Deploy the backend migration and API behavior. The migration rewrites only `repositories.name`; it does not modify configuration names, clone URLs, branches, scan records, or findings.
2. Deploy the frontend, which omits repository `name` on create and displays the repository and branch separately from the configuration name.
3. Rollback is code-only for the frontend. Database rollback is not supported by the repository's Alembic convention; restoring old display labels would require a data backup because the prior aliases are replaced.
