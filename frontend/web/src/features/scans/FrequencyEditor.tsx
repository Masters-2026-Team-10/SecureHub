import { useEffect, useState } from "react";
import { Modal } from "../../components/Modal";
import { ScheduleFields } from "./ScheduleFields";
import type { ScanProfile, ScanProfileInput } from "./scan.types";
import { profileToInput, typeLabel } from "./scanSetup";

export function FrequencyEditor({
  profile,
  sourceLabel,
  readOnly,
  saving,
  error,
  onClose,
  onSave,
}: {
  profile: ScanProfile | null;
  sourceLabel: string;
  readOnly: boolean;
  saving: boolean;
  error: string;
  onClose: () => void;
  onSave: (input: ScanProfileInput) => void;
}) {
  const [draft, setDraft] = useState<ScanProfileInput | null>(null);
  useEffect(() => {
    setDraft(profile ? profileToInput(profile) : null);
  }, [profile]);
  if (!profile || !draft) return null;
  return (
    <Modal title="Edit frequency" open onClose={onClose}>
      <div className="frequency-editor">
        <dl className="frequency-context">
          <div>
            <dt>Name</dt>
            <dd>{profile.name}</dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd>{typeLabel(profile.scanType)}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>{sourceLabel}</dd>
          </div>
        </dl>
        <ScheduleFields
          frequency={draft.frequency}
          hour={draft.schedule_hour}
          day={draft.schedule_day}
          disabled={readOnly || saving}
          onChange={(next) => setDraft({ ...draft, ...next })}
        />
        {error && (
          <div className="alert danger" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          {!readOnly && (
            <button
              className="primary"
              type="button"
              disabled={saving}
              onClick={() => onSave(draft)}
            >
              {saving ? "Saving…" : "Save changes"}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
