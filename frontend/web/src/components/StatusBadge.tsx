import {
  CircleAlert,
  CircleCheck,
  CircleDot,
  CircleX,
  Clock,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";
import { useSyncExternalStore } from "react";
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

// Active badges share a display clock so only their elapsed labels redraw.
const clockListeners = new Set<() => void>();
let clockTimer: number | undefined;

function tickClock() {
  if (document.visibilityState !== "visible") return;
  clockListeners.forEach((listener) => listener());
}

function subscribeToClock(listener: () => void) {
  clockListeners.add(listener);
  if (clockListeners.size === 1) {
    clockTimer = window.setInterval(tickClock, 1000);
    document.addEventListener("visibilitychange", tickClock);
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0) {
      window.clearInterval(clockTimer);
      document.removeEventListener("visibilitychange", tickClock);
    }
  };
}

function currentSecond() {
  return Math.floor(Date.now() / 1000) * 1000;
}

function ScanAge({ since }: { since: string }) {
  const now = useSyncExternalStore(subscribeToClock, currentSecond);
  const age = elapsed(since, now);
  return age ? (
    <span className="status-age" title="Time since the scan was requested">
      · {age}
    </span>
  ) : null;
}

export function StatusBadge({
  status,
  since,
}: {
  status: ScanStatus;
  since?: string;
}) {
  const [label, tone, Icon] = STATUS[status] ?? [
    titleCase(status),
    "neutral",
    CircleDot,
  ];
  return (
    <span className={`status tone-${tone} status-${status.toLowerCase()}`}>
      <Icon size={14} aria-hidden="true" />
      {label}
      {since && ACTIVE_SCAN_STATUSES.has(status) && <ScanAge since={since} />}
    </span>
  );
}
