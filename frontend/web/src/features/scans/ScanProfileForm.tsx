import { CodeScanForm } from "./CodeScanForm";
import { WebsiteScanForm } from "./WebsiteScanForm";
import type {
  RepositoryOption,
  ScanProfileInput,
  ScanTypeDefinition,
} from "./scan.types";

interface Props {
  form: ScanProfileInput;
  type: ScanTypeDefinition;
  repositories: RepositoryOption[];
  editing: boolean;
  disabled: boolean;
  message: string;
  onChange: (form: ScanProfileInput) => void;
  onSave: () => void;
  onCancel: () => void;
}

export function ScanProfileForm({
  form,
  type,
  repositories,
  editing,
  disabled,
  message,
  onChange,
  onSave,
  onCancel,
}: Props) {
  const validTarget =
    type.targetKind === "repository"
      ? Boolean(form.repository_id)
      : Boolean(form.target_url && form.authorization_confirmed);
  return (
    <section className="card scanprofileform">
      <div className="sectionhead">
        <div>
          <h2>
            {editing ? "Edit" : "Add"} {type.label.toLowerCase()}
          </h2>
          <p>Save the source and optional recurring schedule once.</p>
        </div>
        {editing && (
          <button className="secondary" onClick={onCancel}>
            Cancel edit
          </button>
        )}
      </div>
      <ol className="scan-steps" aria-label="Scan setup steps">
        <li>
          <b>1</b>
          <span>
            Choose {type.targetKind === "repository" ? "repository" : "website"}
          </span>
        </li>
        <li>
          <b>2</b>
          <span>
            Set schedule{type.targetKind === "url" ? " and authorization" : ""}
          </span>
        </li>
        <li>
          <b>3</b>
          <span>Save profile, then run</span>
        </li>
      </ol>
      <label>
        Configuration name
        <input
          value={form.name}
          onChange={(event) => onChange({ ...form, name: event.target.value })}
          placeholder={
            type.targetKind === "repository"
              ? "Production repository"
              : "Customer portal"
          }
        />
      </label>
      {type.targetKind === "repository" ? (
        <CodeScanForm
          form={form}
          repositories={repositories}
          onChange={onChange}
        />
      ) : (
        <WebsiteScanForm form={form} onChange={onChange} />
      )}
      <div className="schedulegrid">
        <label>
          Frequency
          <select
            value={form.frequency}
            onChange={(event) =>
              onChange({
                ...form,
                frequency: event.target.value as ScanProfileInput["frequency"],
              })
            }
          >
            <option value="MANUAL">Manual only</option>
            <option value="DAILY">Daily</option>
            <option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option>
          </select>
        </label>
        {form.frequency !== "MANUAL" && (
          <label>
            Run hour (UTC)
            <input
              type="number"
              min="0"
              max="23"
              value={form.schedule_hour}
              onChange={(event) =>
                onChange({ ...form, schedule_hour: Number(event.target.value) })
              }
            />
          </label>
        )}
        {["WEEKLY", "MONTHLY"].includes(form.frequency) && (
          <label>
            {form.frequency === "WEEKLY" ? "Weekday (1=Mon)" : "Day of month"}
            <input
              type="number"
              min="1"
              max={form.frequency === "WEEKLY" ? 7 : 31}
              value={form.schedule_day}
              onChange={(event) =>
                onChange({ ...form, schedule_day: Number(event.target.value) })
              }
            />
          </label>
        )}
      </div>
      <button
        className="primary"
        disabled={
          disabled || !type.configured || !form.name.trim() || !validTarget
        }
        onClick={onSave}
      >
        {editing ? "Save changes" : "Add scan configuration"}
      </button>
      {message && (
        <div className="alert info" role="status">
          {message}
        </div>
      )}
    </section>
  );
}
