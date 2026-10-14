import {
  Ban,
  CircleAlert,
  CircleCheck,
  CircleDot,
  CircleX,
  Clock,
  LoaderCircle,
  RotateCw,
  type LucideIcon,
} from "lucide-react";
import { isActiveScan } from "../features/scans/scanStatus";
import { elapsed, titleCase } from "../lib/format";

const STATUS: Record<string, [string, string, LucideIcon]> = {
  QUEUED: ["Queued", "neutral", Clock],
  RUNNING: ["Running", "info", LoaderCircle],
  RETRY_WAIT: ["Retrying", "warning", RotateCw],
  PROCESSING_RESULTS: ["Processing results", "info", LoaderCircle],
  SUCCEEDED: ["Completed", "success", CircleCheck],
  INCOMPLETE: ["Incomplete", "warning", CircleAlert],
  FAILED: ["Failed", "danger", CircleX],
  CANCELLATION_REQUESTED: ["Cancelling", "neutral", Ban],
  CANCELLED: ["Cancelled", "neutral", Ban],
};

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
  const age = since && isActiveScan(status) ? elapsed(since) : "";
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
