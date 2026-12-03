# Proposal

## Why

The SAST create form uses one name for both the saved scan configuration and its linked repository, while editing changes only the configuration name. This leaves confusing, stale-looking source labels and makes the persisted repository name depend on a configuration label.

## What Changes

- Define the scan configuration name as an independent user-facing label for both SAST and DAST configurations.
- Store a canonical GitHub `owner/repository` source name in `repositories.name`, derived from the validated clone URL, and keep the clone URL and default branch as separate source fields.
- Display the configuration name and scan source independently in the saved configuration list. SAST shows repository and branch; DAST shows its target URL.
- Backfill existing GitHub repository names from their clone URLs so existing scan history and finding summaries use canonical source names.

## Capabilities

### New Capabilities

- `scan-configurations`: Saved SAST and DAST configuration names, source identity, and display behavior.

### Modified Capabilities

None.

## Impact

- Frontend scan configuration create/edit forms, saved configuration rows, API types, and related tests.
- Projects API repository creation contract and backend repository validation/storage.
- PostgreSQL migration for existing `repositories.name` values; scan history and finding summaries continue to use the stored canonical source name.
