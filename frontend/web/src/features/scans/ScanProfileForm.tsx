import type { ReactNode } from "react";
import { CodeScanForm } from "./CodeScanForm";
import { WebsiteScanForm } from "./WebsiteScanForm";
import { ScheduleFields } from "./ScheduleFields";
import type { Repository } from "../../types/domain";
import type { ScanSetupDraft, ScanTypeDefinition } from "./scan.types";
import {
  PROFILE_NAME_MAX,
  PROFILE_NAME_MIN,
  type DraftFieldErrors,
} from "./scanSetup";

interface Props {
  draft: ScanSetupDraft;
  type: ScanTypeDefinition;
  repositories: Repository[];
  disabled: boolean;
  saving: boolean;
  onChange: (draft: ScanSetupDraft) => void;
  onSave: () => void;
  followUp?: ReactNode;
  errors?: DraftFieldErrors;
  editing?: boolean;
  embedded?: boolean;
  /** Default branch GitHub reported for the draft URL, when known. */
  detectedBranch?: string;
}

function ProfileFields({
  draft,
  type,
  repositories,
  disabled,
  saving,
  onChange,
  onSave,
  followUp,
  errors = {},
  editing = false,
  detectedBranch = "",
}: Omit<Props, "embedded">) {
  const nameOk =
    draft.name.trim().length >= PROFILE_NAME_MIN &&
    draft.name.trim().length <= PROFILE_NAME_MAX;
  return (
    <>
      <label>
        Name
        <input
          aria-label="Name"
          aria-invalid={Boolean(errors.name)}
          value={draft.name}
          disabled={disabled || saving}
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
          placeholder={
            type.targetKind === "repository"
              ? "Production repository"
              : "Customer portal"
          }
        />
        <small>
          {type.targetKind === "repository"
            ? "Used as the repository name and the saved configuration name."
            : "Name of this website scan configuration."}
        </small>
        {errors.name && (
          <small className="field-error" role="alert">
            {errors.name}
          </small>
        )}
      </label>
      {type.targetKind === "repository" ? (
        <CodeScanForm
          draft={draft}
          repositories={repositories}
          disabled={disabled || saving}
          errors={errors}
          detectedBranch={detectedBranch}
          onChange={onChange}
        />
      ) : (
        <WebsiteScanForm
          draft={draft}
          disabled={disabled || saving}
          errors={errors}
          onChange={onChange}
        />
      )}
      <ScheduleFields
        frequency={draft.frequency}
        hour={draft.schedule_hour}
        day={draft.schedule_day}
        disabled={disabled || saving}
        onChange={(next) => onChange({ ...draft, ...next })}
      />
      <p className="field-hint">
        Save now; run manually or on the selected schedule. Saving does not
        start a scan.
      </p>
      <button
        className="primary"
        type="button"
        disabled={disabled || saving || !type.configured || !nameOk}
        onClick={onSave}
      >
        {saving
          ? "Saving…"
          : editing
            ? "Save changes"
            : "Save scan configuration"}
      </button>
      {followUp}
    </>
  );
}

export function ScanProfileForm({ embedded = false, ...props }: Props) {
  const fields = <ProfileFields {...props} />;
  if (embedded) return fields;
  return <section className="card scanprofileform">{fields}</section>;
}
