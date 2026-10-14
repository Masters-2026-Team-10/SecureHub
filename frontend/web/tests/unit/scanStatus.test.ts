import { expect, it } from "vitest";
import {
  ACTIVE_SCAN_MESSAGES,
  ACTIVE_SCAN_STATUSES,
  isActiveScan,
} from "../../src/features/scans/scanStatus";

it("keeps polling every status the scanner can still change", () => {
  for (const status of [
    "QUEUED",
    "RUNNING",
    "RETRY_WAIT",
    "PROCESSING_RESULTS",
    "CANCELLATION_REQUESTED",
  ]) {
    expect(isActiveScan(status)).toBe(true);
  }
  for (const status of ["SUCCEEDED", "INCOMPLETE", "FAILED", "CANCELLED"]) {
    expect(isActiveScan(status)).toBe(false);
  }
});

it("has a progress message for every active status", () => {
  for (const status of ACTIVE_SCAN_STATUSES) {
    expect(ACTIVE_SCAN_MESSAGES[status]).toBeTruthy();
  }
});
