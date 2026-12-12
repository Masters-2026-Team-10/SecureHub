import {
  CircleAlert,
  CircleCheck,
  CircleDot,
  CircleX,
  Clock,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";
import { elapsed, titleCase } from "../lib/format";
import { ACTIVE_SCAN_STATUSES, type ScanStatus } from "../types/domain";

const STATUS: Record<string, [string, string, LucideIcon]> = {
  QUEUED: ["Queued", "neutral", Clock],
  RUNNING: ["Running", "info", LoaderCircle],
  RETRY_WAIT: ["Retrying", "warning", Clock],
  PROCESSING_RESULTS: ["Processing results", "info", LoaderCircle],
  CANCELLATION_REQUESTED: ["Cancelling", "warning", CircleAlert],
  SUCCEEDED: ["Completed", "success", CircleCheck],
  INCOMPLETE: ["Incomplete", "warning", CircleAlert],
  FAILED: ["Failed", "danger", CircleX],
  CANCELLED: ["Cancelled", "neutral", CircleDot],
};

export function StatusBadge({
  status,
  since,
  now,
}: {
  status: ScanStatus;
  since?: string;
  now?: number;
}) {
  const [label, tone, Icon] = STATUS[status] ?? [
    titleCase(status),
    "neutral",
    CircleDot,
  ];
  const age =
    since && ACTIVE_SCAN_STATUSES.has(status) ? elapsed(since, now) : "";
  return (
    <span className={`status tone-${tone} status-${status.toLowerCase()}`}>
      <Icon size={14} aria-hidden="true" />
      {label}
      {age && (
        <span className="status-age" title="Time since the scan was requested">
          · {age}
        </span>
      )}
    </span>
  );
}
