import { WEEKDAYS } from "./scanSetup";
import type { ScanProfileInput } from "./scan.types";

export function ScheduleFields({
  frequency,
  hour,
  day,
  disabled,
  onChange,
}: {
  frequency: ScanProfileInput["frequency"];
  hour: number;
  day: number;
  disabled?: boolean;
  onChange: (next: {
    frequency?: ScanProfileInput["frequency"];
    schedule_hour?: number;
    schedule_day?: number;
  }) => void;
}) {
  return (
    <div className="schedulegrid">
      <label>
        Frequency
        <select
          aria-label="Frequency"
          value={frequency}
          disabled={disabled}
          onChange={(event) =>
            onChange({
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
      {frequency !== "MANUAL" && (
        <label>
          Run hour (UTC)
          <input
            aria-label="Run hour (UTC)"
            type="number"
            min={0}
            max={23}
            disabled={disabled}
            value={hour}
            onChange={(event) =>
              onChange({ schedule_hour: Number(event.target.value) })
            }
          />
        </label>
      )}
      {frequency === "WEEKLY" && (
        <label>
          Weekday
          <select
            aria-label="Weekday"
            value={day}
            disabled={disabled}
            onChange={(event) =>
              onChange({ schedule_day: Number(event.target.value) })
            }
          >
            {WEEKDAYS.map((weekday) => (
              <option key={weekday.value} value={weekday.value}>
                {weekday.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {frequency === "MONTHLY" && (
        <label>
          Day of month
          <input
            aria-label="Day of month"
            type="number"
            min={1}
            max={31}
            disabled={disabled}
            value={day}
            onChange={(event) =>
              onChange({ schedule_day: Number(event.target.value) })
            }
          />
          <small>
            For short months the backend runs on the last day of that month. A
            day of 31 becomes 28 or 29 in February.
          </small>
        </label>
      )}
    </div>
  );
}
