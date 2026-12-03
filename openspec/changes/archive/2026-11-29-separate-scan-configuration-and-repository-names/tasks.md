# Tasks

## 1. Canonical repository identity

- [x] 1.1 Derive and store `owner/repository` from the validated GitHub clone URL on repository creation; accept an optional legacy `name` request field without allowing it to override the derived value, and verify with backend regression tests.
- [x] 1.2 Add an Alembic migration that backfills existing `repositories.name` values from their clone URLs; verify URL normalization with migration tests.

## 2. Configuration form and source display

- [x] 2.1 Make the configuration name field independent in create/edit forms and omit repository `name` from the frontend create request; verify with scan configuration form/save tests.
- [x] 2.2 Render SAST repository name plus branch and DAST target URL beneath each configuration name, regardless of whether the texts match; verify with Scans page tests.

## 3. Integration verification

- [x] 3.1 Run OpenSpec validation, affected backend tests, frontend formatting, lint, tests, typecheck, build, and bundle-budget check; resolve any failures caused by this change.
