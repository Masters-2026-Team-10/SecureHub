import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { Findings } from "../../src/features/findings/FindingsPage";
import type { Finding } from "../../src/types/domain";

function HistoryControls() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="url">{location.pathname + location.search}</output>
      <button onClick={() => navigate(-1)}>Back</button>
      <button onClick={() => navigate(1)}>Forward</button>
    </>
  );
}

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
    <MemoryRouter initialEntries={["/projects/project-1/findings"]}>
      <Findings
        projectId="project-1"
        findings={findings}
        projectRole="VIEWER"
        members={[]}
        api={vi.fn().mockResolvedValue([])}
        reload={vi.fn()}
      />
      <HistoryControls />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: /Accepted 1/ }));
  expect(screen.getAllByText("Accepted issue").length).toBeGreaterThan(0);
  expect(screen.queryByText("Open issue")).not.toBeInTheDocument();
});

it("opens a finding in a URL-backed drawer and restores it with browser history", async () => {
  const finding: Finding = {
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
  };
  render(
    <MemoryRouter initialEntries={["/projects/project-1/findings?scan=scan-1"]}>
      <Findings
        projectId="project-1"
        findings={[finding]}
        projectRole="VIEWER"
        api={vi.fn().mockResolvedValue([])}
        reload={vi.fn()}
      />
      <HistoryControls />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: /Open issue/ }));
  expect(
    screen.getByRole("dialog", { name: "Finding Open issue" }),
  ).toBeInTheDocument();
  expect(screen.getByTestId("url")).toHaveTextContent(
    "scan=scan-1&finding=one",
  );
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(
    screen.getByRole("dialog", { name: "Finding Open issue" }),
  ).toBeInTheDocument();
});
