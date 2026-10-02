import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { SecurityIdentifiers } from "../../src/features/findings/SecurityIdentifiers";

it("normalizes and displays scanner identifiers", () => {
  render(
    <SecurityIdentifiers
      finding={{ ruleId: "rule", evidence: { cve: "2026-1234", cweId: 79 } }}
    />,
  );
  expect(screen.getByText("CVE-2026-1234")).toBeInTheDocument();
  expect(screen.getByText("CWE-79")).toBeInTheDocument();
});
