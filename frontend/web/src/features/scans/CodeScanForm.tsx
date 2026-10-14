import type { Repository } from "../../types/domain";
import type { ScanSetupDraft } from "./scan.types";
import { findRepositoryByUrl, type DraftFieldErrors } from "./scanSetup";

export function CodeScanForm({
  draft,
  repositories,
  onChange,
  disabled,
  errors = {},
}: {
  draft: ScanSetupDraft;
  repositories: Repository[];
  onChange: (draft: ScanSetupDraft) => void;
  disabled?: boolean;
  errors?: DraftFieldErrors;
}) {
  const matched = findRepositoryByUrl(repositories, draft.clone_url);
  const mismatch =
    matched &&
    matched.defaultBranch !== (draft.default_branch.trim() || "main");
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
          Used when registering a new repository. The default is main.
        </small>
        {errors.default_branch && (
          <small className="field-error" role="alert">
            {errors.default_branch}
          </small>
        )}
      </label>
      {matched && (
        <p className={mismatch ? "alert danger" : "field-hint"} role="status">
          {mismatch
            ? `This repository is already connected on branch ${matched.defaultBranch}. The stored branch cannot be changed from here.`
            : `This repository is already connected on branch ${matched.defaultBranch}.`}
        </p>
      )}
    </>
  );
}
