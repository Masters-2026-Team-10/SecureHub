import { expect, it } from "vitest";
import { findingScanType } from "../../src/features/findings/findingScope";
import { severityLevel } from "../../src/components/SeverityBadge";

it("classifies scan type from the matching scan or built-in scanner aliases", () => {
  expect(
    findingScanType(
      {
        id: "1",
        scanId: "scan-1",
        scanner: "other",
        ruleId: "x",
        title: "t",
        severity: "HIGH",
        reviewState: "NEEDS_REVIEW",
        evidence: {},
      },
      [
        {
          id: "scan-1",
          targetType: "DAST",
          target: "https://example.test",
          status: "SUCCEEDED",
          createdAt: "2026-10-02T00:00:00Z",
          findingCount: 1,
        },
      ],
    ),
  ).toBe("DAST");
  expect(
    findingScanType({
      id: "2",
      scanId: "missing",
      scanner: "semgrep",
      ruleId: "x",
      title: "t",
      severity: "ERROR",
      reviewState: "NEEDS_REVIEW",
      evidence: {},
    }),
  ).toBe("SAST");
  expect(
    findingScanType({
      id: "3",
      scanId: "missing",
      scanner: "custom",
      ruleId: "x",
      title: "Looks like a DAST finding",
      severity: "HIGH",
      reviewState: "NEEDS_REVIEW",
      evidence: {},
    }),
  ).toBe("OTHER");
});

it("maps scanner severity aliases without treating them as scan failures", () => {
  expect(severityLevel("ERROR")).toBe("high");
  expect(severityLevel("INFORMATIONAL")).toBe("info");
  expect(severityLevel("WEIRD")).toBe("unmapped");
});
