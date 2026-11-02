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

const ACTIVE_STATUSES = new Set([
  "QUEUED",
  "RUNNING",
  "RETRY_WAIT",
  "PROCESSING_RESULTS",
  "CANCELLATION_REQUESTED",
]);

export function StatusBadge({
  status,
  since,
}: {
  status: string;
  since?: string;
}) {
  const [label, tone, Icon] = STATUS[status] ?? [
    titleCase(status),
    "neutral",
    CircleDot,
  ];
  const age = since && ACTIVE_STATUSES.has(status) ? elapsed(since) : "";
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
