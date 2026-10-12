---
name: securehub-page-scans
description: Use when changing the SecureHub Scans page: saved scan configurations, SAST repository and DAST website forms, schedules and frequency, running a scan, or the scan history table.
---

# SecureHub Scans page

## Read first

1. [`securehub-frontend-shared`](../../../.apm/skills/securehub-frontend-shared/SKILL.md): shell, data loading, performance, accessibility rules.
2. [`securehub-visual-design`](../../../.apm/skills/securehub-visual-design/SKILL.md): one light theme, logo, palette, copy.
3. [`securehub-engineering-standards`](../../../.apm/skills/securehub-engineering-standards/SKILL.md) and its `references/typescript-react.md`.

## Route and files

- Route: `/projects/:projectId/scans` (legacy `/sources` redirects here).
- `frontend/web/src/features/scans/ScansPage.tsx`
- `frontend/web/src/features/scans/ScanProfileForm.tsx`
- `frontend/web/src/features/scans/CodeScanForm.tsx`
- `frontend/web/src/features/scans/WebsiteScanForm.tsx`
- `frontend/web/src/features/scans/ScheduleFields.tsx`
- `frontend/web/src/features/scans/FrequencyEditor.tsx`
- `frontend/web/src/features/scans/ScanHistory.tsx`
- `frontend/web/src/features/scans/saveScanConfiguration.ts`
- `frontend/web/src/features/scans/scanSetup.ts`
- `frontend/web/src/features/scans/useScans.ts`

## Data

Resources: `repos`, `scanProfiles`, `scanTypes`, `scans`. Calls: `scansApi.createProfile/updateProfile/runProfile/profiles`, `projectsApi.repositories/addRepository`. Scan polling: 1.5 s while any scan is QUEUED or RUNNING, else the shared backoff.

## Roles

`VIEWER` is read-only (`readOnly = role === "VIEWER"`); Editors and Owners create, edit and run configurations. The API enforces this too.

## Layout and states

- Cards: `Saved scan configurations` and `Scan history` (`h2.card-heading`).
- Sort headers use `ArrowUpDown` / `ArrowUp` / `ArrowDown` with `aria-sort` on the `th`, 32 px tall.
- Scan target links are named `<visible target>, inspect scan` (accessible name starts with the visible text).

## Performance budget

- Slow 3G (400 ms RTT, 400 kbit/s, 4x CPU) usable within the `npm run test:perf` budget (6 s guard; 3 s target).
- CLS <= 0.05 on desktop and mobile; no long task over 200 ms; worst interaction <= 200 ms.

## Do not

- SAST takes approved public HTTPS GitHub repositories only; DAST needs an exact authorized HTTPS target. Never relax these in the UI.
- Do not refetch everything after a run; reload the page resources (`reload`) and let scan polling take over.
- No text-character icons (`↕`, `→`); use Lucide with `aria-hidden`.

## Verify

- Tests: `tests/unit/ProjectScans.test.tsx`, `ScanProfileForm.test.tsx`, `FrequencyEditor.test.tsx`, `ScanHistory.test.tsx`, `saveScanConfiguration.test.ts`, `scanSetup.test.ts`.
- From `frontend/web`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run budget`. With the local stack up: `npm run test:perf` and `npm run test:e2e`. Screenshot the page at 1440 px and 390 px, with the OS in dark mode as well (the app must stay light).
- Update this skill in the same PR when the page's route, data, roles or rules change, then run `apm install`.
