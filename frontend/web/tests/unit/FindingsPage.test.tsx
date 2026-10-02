import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Findings } from "../../src/features/findings/FindingsPage";
import type { Finding } from "../../src/types/domain";

it("filters findings by review state", async () => {
  const findings: Finding[] = [
    {
      id: "one",
      scanId: "scan-1",
      title: "Open issue",
      ruleId: "CWE-79",
      location: "a.js",
      assignee: null,
      reviewState: "NEEDS_REVIEW",
      severity: "HIGH",
      scanner: "semgrep",
      evidence: {},
    },
    {
      id: "two",
      scanId: "scan-1",
      title: "Accepted issue",
      ruleId: "CWE-89",
      location: "b.js",
      assignee: null,
      reviewState: "ACCEPTED",
      severity: "LOW",
      scanner: "semgrep",
      evidence: {},
    },
  ];
  render(
    <Findings
      projectId="project-1"
      findings={findings}
      projectRole="VIEWER"
      members={[]}
      api={vi.fn().mockResolvedValue([])}
      reload={vi.fn()}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: /Accepted 1/ }));
  expect(screen.getAllByText("Accepted issue").length).toBeGreaterThan(0);
  expect(screen.queryByText("Open issue")).not.toBeInTheDocument();
});
