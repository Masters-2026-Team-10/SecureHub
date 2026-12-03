import { render, screen, waitFor } from "@testing-library/react";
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
  await userEvent.selectOptions(
    screen.getByRole("combobox", { name: "Review state" }),
    "ACCEPTED",
  );
  expect(screen.getAllByText("Accepted issue").length).toBeGreaterThan(0);
  expect(screen.queryByText("Open issue")).not.toBeInTheDocument();
  expect(screen.getByText(/1 of 2 loaded/)).toBeInTheDocument();
});

it("applies type, severity aliases, review state, and search together", async () => {
  const findings: Finding[] = [
    {
      id: "sast-high",
      scanId: "scan-sast",
      title: "Injection",
      ruleId: "CWE-89",
      location: "a.py",
      assignee: null,
      reviewState: "NEEDS_REVIEW",
      severity: "ERROR",
      scanner: "semgrep",
      evidence: {},
    },
    {
      id: "dast-info",
      scanId: "scan-dast",
      title: "Cookie flags",
      ruleId: "10010",
      location: "/",
      assignee: null,
      reviewState: "TO_FIX",
      severity: "INFORMATIONAL",
      scanner: "zap",
      evidence: {},
    },
    {
      id: "other",
      scanId: "scan-custom",
      title: "Custom rule",
      ruleId: "X-1",
      location: "bin",
      assignee: null,
      reviewState: "NEEDS_REVIEW",
      severity: "WEIRD",
      scanner: "custom-scanner",
      evidence: {},
    },
  ];
  render(
    <MemoryRouter initialEntries={["/projects/project-1/findings"]}>
      <Findings
        projectId="project-1"
        findings={findings}
        scans={[
          {
            id: "scan-sast",
            targetType: "SAST",
            target: "repo",
            status: "SUCCEEDED",
            createdAt: "2026-10-02T00:00:00Z",
            findingCount: 1,
          },
        ]}
        projectRole="VIEWER"
        api={vi.fn().mockResolvedValue([])}
        reload={vi.fn()}
      />
    </MemoryRouter>,
  );
  expect(screen.getByRole("button", { name: /Injection/ }).textContent).toMatch(
    /High/,
  );
  expect(screen.queryByText(/High · ERROR/)).not.toBeInTheDocument();
  await userEvent.selectOptions(
    screen.getByRole("combobox", { name: "Scan type" }),
    "SAST",
  );
  await userEvent.selectOptions(
    screen.getByRole("combobox", { name: "Severity" }),
    "high",
  );
  await userEvent.type(screen.getByLabelText("Search findings"), "inject");
  expect(screen.getByText("Injection")).toBeInTheDocument();
  expect(screen.queryByText("Cookie flags")).not.toBeInTheDocument();
  expect(screen.queryByText("Custom rule")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  expect(screen.getByText("Cookie flags")).toBeInTheDocument();
  expect(screen.getByText("Custom rule")).toBeInTheDocument();
});

it("does not open a finding when Enter is used on the sort control", async () => {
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
    <MemoryRouter initialEntries={["/projects/project-1/findings"]}>
      <Findings
        projectId="project-1"
        findings={[finding]}
        projectRole="VIEWER"
        api={vi.fn().mockResolvedValue([])}
        reload={vi.fn()}
      />
    </MemoryRouter>,
  );
  const sort = screen.getByRole("combobox", { name: "Sort findings" });
  sort.focus();
  await userEvent.keyboard("{Enter}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("sorts findings by severity rank rather than alphabetically", () => {
  const base = {
    scanId: "scan-1",
    ruleId: "CWE-79",
    location: "a.js",
    assignee: null,
    reviewState: "NEEDS_REVIEW" as const,
    scanner: "semgrep",
    evidence: {},
  };
  const findings: Finding[] = [
    { ...base, id: "low", title: "Low issue", severity: "LOW" },
    { ...base, id: "critical", title: "Critical issue", severity: "CRITICAL" },
    { ...base, id: "medium", title: "Medium issue", severity: "MEDIUM" },
    { ...base, id: "high", title: "High issue", severity: "HIGH" },
  ];
  render(
    <MemoryRouter initialEntries={["/projects/project-1/findings"]}>
      <Findings
        projectId="project-1"
        findings={findings}
        projectRole="VIEWER"
        api={vi.fn().mockResolvedValue([])}
        reload={vi.fn()}
      />
    </MemoryRouter>,
  );
  const titles = screen
    .getAllByRole("button", { name: /issue/ })
    .map((button) => button.querySelector("b")?.textContent);
  expect(titles).toEqual([
    "Critical issue",
    "High issue",
    "Medium issue",
    "Low issue",
  ]);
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

it("keeps the typed search in the box, filters the list, and mirrors it in the URL", async () => {
  const base = {
    scanId: "scan-1",
    ruleId: "CWE-79",
    location: "a.js",
    assignee: null,
    reviewState: "NEEDS_REVIEW" as const,
    severity: "HIGH",
    scanner: "semgrep",
    evidence: {},
  };
  const findings: Finding[] = [
    { ...base, id: "sql", title: "SQL injection" },
    { ...base, id: "xss", title: "Reflected XSS" },
  ];
  render(
    <MemoryRouter initialEntries={["/projects/project-1/findings"]}>
      <Findings
        projectId="project-1"
        findings={findings}
        projectRole="VIEWER"
        api={vi.fn().mockResolvedValue([])}
        reload={vi.fn()}
      />
      <HistoryControls />
    </MemoryRouter>,
  );
  const search = screen.getByLabelText("Search findings");
  await userEvent.type(search, "sql");
  expect(search).toHaveValue("sql");
  expect(
    await screen.findByText("1 of 2 loaded · Search: sql"),
  ).toBeInTheDocument();
  expect(screen.queryByText("Reflected XSS")).not.toBeInTheDocument();
  // Written to the URL once typing pauses.
  await waitFor(() =>
    expect(screen.getByTestId("url")).toHaveTextContent("q=sql"),
  );

  await userEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  expect(search).toHaveValue("");
  expect(await screen.findByText("Reflected XSS")).toBeInTheDocument();
  expect(screen.getByTestId("url")).not.toHaveTextContent("q=");
});

it("fills the search box from a shared URL", async () => {
  const finding: Finding = {
    id: "one",
    scanId: "scan-1",
    title: "Cookie flags",
    ruleId: "10010",
    location: "/",
    assignee: null,
    reviewState: "NEEDS_REVIEW",
    severity: "LOW",
    scanner: "zap",
    evidence: {},
  };
  render(
    <MemoryRouter initialEntries={["/projects/project-1/findings?q=cookie"]}>
      <Findings
        projectId="project-1"
        findings={[finding]}
        projectRole="VIEWER"
        api={vi.fn().mockResolvedValue([])}
        reload={vi.fn()}
      />
    </MemoryRouter>,
  );
  expect(screen.getByLabelText("Search findings")).toHaveValue("cookie");
  expect(await screen.findByText("Cookie flags")).toBeInTheDocument();
});

it("does not write a search to the URL after Reset filters clears it", async () => {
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
    <MemoryRouter initialEntries={["/projects/project-1/findings?sev=high"]}>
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
  const search = screen.getByLabelText("Search findings");
  await userEvent.type(search, "open");
  await userEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  expect(search).toHaveValue("");
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(screen.getByTestId("url")).not.toHaveTextContent("q=");
  expect(screen.getByTestId("url")).not.toHaveTextContent("sev=");
});
