import type { ScanSetupDraft } from "./scan.types";
import type { DraftFieldErrors } from "./scanSetup";

export function WebsiteScanForm({
  draft,
  onChange,
  disabled,
  errors = {},
}: {
  draft: ScanSetupDraft;
  onChange: (draft: ScanSetupDraft) => void;
  disabled?: boolean;
  errors?: DraftFieldErrors;
}) {
  return (
    <>
      <label>
        Website URL
        <input
          aria-label="Website URL"
          aria-invalid={Boolean(errors.target_url)}
          type="url"
          value={draft.target_url || ""}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...draft, target_url: event.target.value })
          }
          placeholder="https://your-authorized-site.example"
        />
        <small>
          Public HTTPS only. For the local Docker test site, use{" "}
          <code>http://vulnerable-web:3000</code>. Other private targets,
          credentials, fragments, and custom ports are blocked.
        </small>
        {errors.target_url && (
          <small className="field-error" role="alert">
            {errors.target_url}
          </small>
        )}
      </label>
      <label className="authorization">
        <input
          type="checkbox"
          disabled={disabled}
          checked={draft.authorization_confirmed}
          onChange={(event) =>
            onChange({
              ...draft,
              authorization_confirmed: event.target.checked,
            })
          }
        />
        <span>
          I confirm that I own this website or have explicit permission to
          perform security testing.
        </span>
        {errors.authorization && (
          <small className="field-error" role="alert">
            {errors.authorization}
          </small>
        )}
      </label>
    </>
  );
}
