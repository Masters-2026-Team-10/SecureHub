import axe from "axe-core";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { LoginPage } from "../../src/auth/LoginPage";
import { Findings } from "../../src/features/findings/FindingsPage";
import { Sidebar } from "../../src/layout/Sidebar";
import type { Finding } from "../../src/types/domain";

afterEach(() => vi.restoreAllMocks());

// jsdom performs no layout or painting, so colour contrast is checked in a real browser instead.
async function violations(container: Element) {
  const results = await axe.run(container, {
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
    },
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(", ")}`,
  );
}

it("renders the sign-in form without automated WCAG violations", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ provider: "database" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  const { container } = render(<LoginPage onLogin={vi.fn()} />);
  await screen.findByLabelText("Email address");
  expect(await violations(container)).toEqual([]);
});

it("renders desktop and mobile navigation without automated WCAG violations", async () => {
  const props = {
    page: "Findings",
    collapsed: false,
    onMobileClose: vi.fn(),
    onToggle: vi.fn(),
    onNavigate: vi.fn(),
  };
  const { container, rerender } = render(
    <Sidebar {...props} mobileOpen={false} />,
  );
  expect(await violations(container)).toEqual([]);
  rerender(<Sidebar {...props} mobileOpen />);
  expect(await violations(container)).toEqual([]);
});

it("renders the findings list without automated WCAG violations", async () => {
  const findings: Finding[] = [
    {
      id: "one",
      scanId: "scan-1",
      title: "SQL injection",
      ruleId: "CWE-89",
      location: "app/db.py:41",
      assignee: null,
      reviewState: "NEEDS_REVIEW",
      severity: "ERROR",
      scanner: "semgrep",
      evidence: {},
    },
    {
      id: "two",
      scanId: "scan-2",
      title: "Missing Content Security Policy",
      ruleId: "10038",
      location: "https://payroll.example/login",
      assignee: null,
      reviewState: "NEEDS_REVIEW",
      severity: "MEDIUM",
      scanner: "zap",
      evidence: {},
    },
  ];
  const { container } = render(
    <MemoryRouter initialEntries={["/projects/project-1/findings"]}>
      <Findings
        projectId="project-1"
        findings={findings}
        projectRole="VIEWER"
        members={[]}
        api={vi.fn().mockResolvedValue([])}
        reload={vi.fn()}
      />
    </MemoryRouter>,
  );
  expect(await violations(container)).toEqual([]);
});
