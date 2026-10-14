import type { ScanStatus } from "../../types/domain";

// Statuses that can still change on their own, so the console keeps polling.
// See docs/design-docs/scanner-orchestration.md for each transition.
export const ACTIVE_SCAN_STATUSES: readonly ScanStatus[] = [
  "QUEUED",
  "RUNNING",
  "RETRY_WAIT",
  "PROCESSING_RESULTS",
  "CANCELLATION_REQUESTED",
];

export function isActiveScan(status: string): boolean {
  return (ACTIVE_SCAN_STATUSES as readonly string[]).includes(status);
}

export const ACTIVE_SCAN_MESSAGES: Record<string, string> = {
  QUEUED: "Waiting for a scanner worker.",
  RUNNING: "Scanner is running. Status updates automatically.",
  RETRY_WAIT:
    "The last attempt did not finish. A retry is scheduled and status updates automatically.",
  PROCESSING_RESULTS:
    "Scanner finished. Findings are being imported and status updates automatically.",
  CANCELLATION_REQUESTED:
    "Cancellation requested. Waiting for the scanner to stop.",
};
