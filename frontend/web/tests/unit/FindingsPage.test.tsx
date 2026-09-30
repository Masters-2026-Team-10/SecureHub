import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Findings } from "../../src/features/findings/FindingsPage";

it("filters findings by review state", async () => {
  const findings = [
    { id: "one", title: "Open issue", ruleId: "CWE-79", location: "a.js", assignee: null, reviewState: "NEEDS_REVIEW", severity: "HIGH", scanner: "semgrep", evidence: {} },
    { id: "two", title: "Accepted issue", ruleId: "CWE-89", location: "b.js", assignee: null, reviewState: "ACCEPTED", severity: "LOW", scanner: "semgrep", evidence: {} },
  ];
  render(<Findings findings={findings} role="VIEWER" members={[]} api={vi.fn().mockResolvedValue([])} reload={vi.fn()} />);
  await userEvent.click(screen.getByRole("button", { name: /Accepted 1/ }));
  expect(screen.getAllByText("Accepted issue").length).toBeGreaterThan(0);
  expect(screen.queryByText("Open issue")).not.toBeInTheDocument();
});
