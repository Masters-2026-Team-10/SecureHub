import { expect, it } from "vitest";
import {
  frequencyLabel,
  scheduleState,
  scheduleSummary,
} from "../../src/features/scans/scanSetup";
import type { ScanProfile } from "../../src/features/scans/scan.types";

const base: ScanProfile = {
  id: "prof-1",
  scanType: "SAST",
  name: "Example",
  frequency: "MANUAL",
  enabled: true,
  scheduleHour: 2,
  scheduleDay: 1,
  authorizationConfirmed: false,
};

it("labels frequency and schedule from the persisted profile", () => {
  expect(frequencyLabel("DAILY")).toBe("Daily");
  expect(scheduleState({ ...base, frequency: "MANUAL" })).toBe("On demand");
  expect(scheduleState({ ...base, frequency: "DAILY", enabled: false })).toBe(
    "Paused",
  );
  expect(scheduleState({ ...base, frequency: "DAILY" })).toBe(
    "Daily · 02:00 UTC",
  );
  expect(scheduleState({ ...base, frequency: "WEEKLY" })).toBe(
    "Monday · 02:00 UTC",
  );
  expect(
    scheduleSummary({
      ...base,
      frequency: "DAILY",
      nextRunAt: "2026-10-12T02:00:00Z",
    }),
  ).toMatch(/Daily · 02:00 UTC · Next/);
  expect(scheduleState({ ...base, frequency: "DAILY", nextRunAt: null })).toBe(
    "Daily · 02:00 UTC",
  );
});
