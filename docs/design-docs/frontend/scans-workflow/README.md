# Scan setup and history refinement

Implemented 11 October 2026 on the current master-based frontend. Direction 2, login/brand, and projects/navigation work were left in place. Backend, API contracts, schemas, permissions, scanner services, and deployment files were not edited.

## What users do now

1. Open a project → **Scans**.
2. Choose **Scan type**: SAST — Code scanning or DAST — Website scanning. The dropdown lists only API metadata; unconfigured types stay disabled. `configured` is not worker health.
3. Fill **one** form (name, source, schedule) and **Save scan configuration**. Saving does not start a scan.
4. SAST internally lists project repositories, reuses an exact `cloneUrl` match, or `POST`s a repository and then `POST`s a profile. These calls are sequential, not atomic.
5. DAST saves a profile only. No repository record is created for a website.
6. An existing source opens **Edit frequency** / the saved row instead of creating a duplicate.
7. **Run now**, pause/resume, and frequency edits stay separate actions on the saved list.
8. **Scan history** lives on **Overview** (and the standalone workspace Scans view). The Scans tab links there.

The rejected repository dropdown, Plus button, and Add Git repository popup are gone. Numbered setup lists are gone.

## Honest states

| Situation | UI |
|---|---|
| Scan-type metadata missing | Unavailable message; no invented SAST/DAST enablement |
| Type listed but `configured: false` | Disabled option + explanation |
| Repository already in the project | Reuse its id; show stored branch |
| Entered branch ≠ stored branch | Explain mismatch; do not PATCH or register an alias |
| Source already has a profile | “This source already has a scan configuration” |
| Repository POST ok, profile POST fails | Keep the id and form; “Repository added; scan configuration could not be saved” |
| Profile saved, refresh fails | Keep success; **Refresh list** retries the read only |
| `409` | Reconcile and expose the existing row |
| Manual-only schedule | “Manual only”, not “Paused” |
| Run accepted | `202` queued; that row shows Queuing…; other rows stay usable |
| History window | Latest 100 scans; filters/counts apply to the loaded list |

Registration records a public GitHub HTTPS `.git` URL. `approved: true` means the row was stored in SecureHub, not that GitHub access was tested. The default branch is read from GitHub by the API and applied to the form; a branch the user typed is never overwritten.

## Backend / integration gaps (unchanged)

- No GitHub account/organization repository directory and no private-repo OAuth.
- The stored branch can be corrected through `PATCH …/repositories/{id}`; renaming a source or pointing it at another URL is still unsupported.
- URL uniqueness is exact `clone_url` / lowercase trimmed DAST URL — not canonical Git aliases.
- No scan cancel, progress percent, or scan-by-id endpoint.
- Monthly short months clamp to the last day (`next_schedule` in `backend/shared/securehub/validation.py`).
- Sources remains an inventory page; it is not required before scan setup.

## Files

- `frontend/web/src/features/scans/{ScansPage,ScanProfileForm,CodeScanForm,WebsiteScanForm,FrequencyEditor,saveScanConfiguration,scanSetup,useDetectedDefaultBranch,ScanHistory}.tsx`
- `frontend/web/src/features/projects/ProjectWorkspace.tsx`
- `frontend/web/src/api/endpoints/{projects,scans}.ts`
- Tests under `frontend/web/tests/unit/` for save orchestration, frequency PUT, Overview history

## Visual check (11 October 2026)

Verified on the running Vite app at `http://127.0.0.1:5173` as Demo Owner. No repository selector, Add Git popup, or numbered setup list remains.

| Check | Result |
|---|---|
| Desktop SAST form | Scan type dropdown, one name/URL/branch/frequency form, saved list with Edit frequency / Run now |
| DAST form | Website URL + authorization checkbox; Git fields hidden |
| Edit frequency | Read-only name/type/source, prefilled Manual only, Cancel/Save, Escape restores focus |
| Overview history | Table under summary; latest-100 note; View results opens `?scan=` Findings |
| Old `?scanDetail=` on Scans | Redirects to Overview and keeps the selected scan |
| Mobile 390px | Fields stack; no leftover wizard steps |

![SAST setup, desktop](scans-sast-desktop.png)
![Edit frequency popup](scans-frequency-editor.png)
![Overview scan history](scans-overview-history.png)
![SAST setup, mobile](scans-sast-mobile.png)

Mutation checks used unit mocks only. No scan was launched against a real target.

## Checks run

From `frontend/web`: `npm run format`, `format:check`, `lint`, `typecheck`, `npm test` (53 passed), `npm run build`. `git diff -- backend` is empty for this task. Pre-existing workflow/docs/tooling modifications were left untouched. No commit, push, or deploy.
