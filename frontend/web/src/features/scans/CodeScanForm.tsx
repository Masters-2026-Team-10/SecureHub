import type { ScanSetupDraft } from "./scan.types";
import type { DraftFieldErrors } from "./scanSetup";

export function CodeScanForm({
  draft,
  onChange,
  disabled,
  editing = false,
  errors = {},
  detectedBranch = "",
}: {
  draft: ScanSetupDraft;
  onChange: (draft: ScanSetupDraft) => void;
  disabled?: boolean;
  editing?: boolean;
  errors?: DraftFieldErrors;
  /** Default branch GitHub reported for the current URL, once known. */
  detectedBranch?: string;
}) {
  return (
    <>
      <label>
        Public GitHub repository URL
        <input
          aria-label="Public GitHub repository URL"
          aria-invalid={Boolean(errors.clone_url)}
          value={draft.clone_url}
          disabled={disabled}
          readOnly={editing}
          onChange={(event) =>
            onChange({ ...draft, clone_url: event.target.value })
          }
          placeholder="https://github.com/org/repo.git"
        />
        {!editing && <small>Use an HTTPS github.com URL ending in .git.</small>}
        {errors.clone_url && (
          <small className="field-error" role="alert">
            {errors.clone_url}
          </small>
        )}
      </label>
      <label>
        Branch
        <input
          aria-label="Branch"
          aria-invalid={Boolean(errors.default_branch)}
          value={draft.default_branch}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...draft, default_branch: event.target.value })
          }
          placeholder="main"
        />
        <small>Branch to scan for this configuration.</small>
        {!editing && detectedBranch && !errors.default_branch && (
          <small className="field-hint" role="status">
            GitHub reports the default branch as {detectedBranch}.
          </small>
        )}
        {errors.default_branch && (
          <small className="field-error" role="alert">
            {errors.default_branch}
          </small>
        )}
      </label>
    </>
  );
}
