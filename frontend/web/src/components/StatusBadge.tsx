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
  SUCCEEDED: ["Completed", "success", CircleCheck],
  INCOMPLETE: ["Incomplete", "warning", CircleAlert],
  FAILED: ["Failed", "danger", CircleX],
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
  const age =
    since && (status === "QUEUED" || status === "RUNNING")
      ? elapsed(since)
      : "";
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
