import type { Repository } from "../../types/domain";
import type { ScanSetupDraft } from "./scan.types";
import { findRepositoryByUrl, type DraftFieldErrors } from "./scanSetup";

export function CodeScanForm({
  draft,
  repositories,
  onChange,
  disabled,
  errors = {},
  detectedBranch = "",
}: {
  draft: ScanSetupDraft;
  repositories: Repository[];
  onChange: (draft: ScanSetupDraft) => void;
  disabled?: boolean;
  errors?: DraftFieldErrors;
  /** Default branch GitHub reported for the current URL, once known. */
  detectedBranch?: string;
}) {
  const matched = findRepositoryByUrl(repositories, draft.clone_url);
  const branch = draft.default_branch.trim() || "main";
  const mismatch = matched && matched.defaultBranch !== branch;
  return (
    <>
      <label>
        Public GitHub repository URL
        <input
          aria-label="Public GitHub repository URL"
          aria-invalid={Boolean(errors.clone_url)}
          value={draft.clone_url}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...draft, clone_url: event.target.value })
          }
          placeholder="https://github.com/org/repo.git"
        />
        <small>
          HTTPS github.com URLs ending in .git. SecureHub records the URL; it
          does not verify GitHub access until a scan runs.
        </small>
        {errors.clone_url && (
          <small className="field-error" role="alert">
            {errors.clone_url}
          </small>
        )}
      </label>
      <label>
        Default branch
        <input
          aria-label="Default branch"
          aria-invalid={Boolean(errors.default_branch)}
          value={draft.default_branch}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...draft, default_branch: event.target.value })
          }
          placeholder="main"
        />
        <small>
          Used when registering a new repository. SecureHub reads the default
          branch from GitHub for public repositories; edit it to scan another
          branch.
        </small>
        {detectedBranch && !errors.default_branch && (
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
      {matched && (
        <p className={mismatch ? "alert info" : "field-hint"} role="status">
          {mismatch
            ? `This repository is connected on branch ${matched.defaultBranch}. Saving changes the stored branch to ${branch}.`
            : `This repository is already connected on branch ${matched.defaultBranch}.`}
        </p>
      )}
    </>
  );
}
