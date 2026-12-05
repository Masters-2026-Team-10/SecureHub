import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router";
import { ProjectWorkspace } from "../../src/features/projects/ProjectWorkspace";
import type { Scan } from "../../src/types/domain";

const scan: Scan = {
  id: "scan-42",
  targetType: "SAST",
  target: "repo-1",
  status: "SUCCEEDED",
  createdAt: "2026-10-02T00:00:00Z",
  findingCount: 2,
};

const baseProps = {
  projectId: "p1",
  project: { id: "p1", name: "Demo", role: "OWNER" as const },
  repos: [
    {
      id: "repo-1",
      name: "Example repo",
      cloneUrl: "https://github.com/org/example.git",
      defaultBranch: "main",
    },
  ],
  scans: [scan],
  dashboard: {
    scanCount: 1,
    scanStatusCounts: {},
    activeScanCount: 0,
    failedScansLast30Days: 0,
    severityCounts: {},
    limitations: [],
  },
  scanProfiles: [],
  scanTypes: [
    {
      id: "SAST",
      label: "Code scanning",
      description: "Scan a public GitHub repository",
      targetKind: "repository" as const,
      configured: true,
    },
  ],
  findings: [],
  members: { members: [], invitations: [] },
  selectedScan: null,
  setSelectedScan: vi.fn(),
  onViewScan: vi.fn(),
  api: vi.fn(),
  reload: vi.fn(),
};

it("keeps Overview summary actions without scan history", async () => {
  const setTab = vi.fn();
  render(
    <MemoryRouter>
      <ProjectWorkspace {...baseProps} tab="Overview" setTab={setTab} />
    </MemoryRouter>,
  );
  expect(
    screen.queryByRole("heading", { name: "Scan history" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /View results/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.getAllByRole("button", { name: "Configure a scan" }),
  ).toHaveLength(1);
  await userEvent.click(
    screen.getByRole("button", { name: "Configure a scan" }),
  );
  expect(setTab).toHaveBeenCalledWith("Scans");
  expect(
    screen.getByRole("heading", { name: "Rules seen in multiple scans" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Project findings by severity" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "No findings waiting for review" }),
  ).toBeInTheDocument();
  expect(screen.queryByText("Reopened")).not.toBeInTheDocument();
  expect(screen.queryByText("Mean time to remediate")).not.toBeInTheDocument();
});

function LocationProbe() {
  const location = useLocation();
  return (
    <output data-testid="location">
      {location.pathname + location.search}
    </output>
  );
}

it("keeps scan detail on the Scans tab", () => {
  render(
    <MemoryRouter initialEntries={["/projects/p1/scans?scanDetail=scan-42"]}>
      <ProjectWorkspace {...baseProps} tab="Scans" setTab={vi.fn()} />
      <LocationProbe />
    </MemoryRouter>,
  );
  expect(screen.getByTestId("location")).toHaveTextContent(
    "/projects/p1/scans?scanDetail=scan-42",
  );
  expect(
    screen.getByRole("dialog", { name: "Scan scan-42" }),
  ).toBeInTheDocument();
});

it("shows scan history on the Scans tab", () => {
  render(
    <MemoryRouter>
      <ProjectWorkspace {...baseProps} tab="Scans" setTab={vi.fn()} />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("button", { name: "Add configuration" }),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("Scan type")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "View scan history" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Scan history" }),
  ).toBeInTheDocument();
});

it.each([
  ["EDITOR" as const, true],
  ["VIEWER" as const, false],
])("shows Cancel scan to %s: %s", (role, shown) => {
  render(
    <MemoryRouter initialEntries={["/?scanDetail=scan-42"]}>
      <ProjectWorkspace
        {...baseProps}
        project={{ ...baseProps.project, role }}
        scans={[{ ...scan, status: "QUEUED" }]}
        tab="Scans"
        setTab={vi.fn()}
      />
    </MemoryRouter>,
  );
  expect(screen.queryByRole("button", { name: "Cancel scan" }) !== null).toBe(
    shown,
  );
});
