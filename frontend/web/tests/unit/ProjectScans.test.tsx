import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { ProjectScans } from "../../src/features/scans/ScansPage";
import { projectsApi } from "../../src/api/endpoints/projects";
import { scansApi } from "../../src/api/endpoints/scans";
import type { ScanProfile } from "../../src/features/scans/scan.types";
import type { ProjectRole } from "../../src/types/domain";

const ownerRole: ProjectRole = "OWNER";

vi.mock("../../src/api/endpoints/projects", () => ({
  projectsApi: {
    repositories: vi.fn(),
    addRepository: vi.fn(),
  },
}));
vi.mock("../../src/api/endpoints/scans", () => ({
  scansApi: {
    profiles: vi.fn(),
    createProfile: vi.fn(),
    updateProfile: vi.fn(),
    runProfile: vi.fn(),
  },
}));

const scanTypes = [
  {
    id: "SAST",
    label: "Code scanning",
    description: "Scan a public GitHub repository",
    targetKind: "repository" as const,
    configured: true,
  },
  {
    id: "DAST",
    label: "Website scanning",
    description: "Scan an authorized website",
    targetKind: "url" as const,
    configured: true,
  },
];

const profile: ScanProfile = {
  id: "prof-1",
  scanType: "SAST",
  name: "Example",
  repositoryId: "repo-1",
  frequency: "DAILY",
  enabled: false,
  scheduleHour: 3,
  scheduleDay: 2,
  authorizationConfirmed: false,
  nextRunAt: null,
};

const repo = {
  id: "repo-1",
  name: "Example",
  cloneUrl: "https://github.com/org/example.git",
  defaultBranch: "main",
};

beforeEach(() => {
  vi.mocked(projectsApi.repositories).mockReset().mockResolvedValue([]);
  vi.mocked(projectsApi.addRepository).mockReset().mockResolvedValue(repo);
  vi.mocked(scansApi.profiles).mockReset().mockResolvedValue([]);
  vi.mocked(scansApi.createProfile).mockReset().mockResolvedValue(profile);
  vi.mocked(scansApi.updateProfile).mockReset().mockResolvedValue(profile);
  vi.mocked(scansApi.runProfile).mockReset().mockResolvedValue({
    requestId: "req-1",
    status: "QUEUED",
  });
});

function renderScans(
  overrides: Partial<ComponentProps<typeof ProjectScans>> = {},
) {
  return render(
    <ProjectScans
      projectId="p1"
      repos={[]}
      profiles={[]}
      scanTypes={scanTypes}
      role={ownerRole}
      reload={vi.fn().mockResolvedValue(undefined)}
      {...overrides}
    />,
  );
}

async function openCreateForm() {
  await userEvent.click(
    screen.getByRole("button", { name: "Add scan configuration" }),
  );
}

it("uses one Scan type dropdown and one save action without a repository picker", async () => {
  renderScans();
  expect(
    screen.queryByRole("dialog", { name: "New scan configuration" }),
  ).not.toBeInTheDocument();
  await openCreateForm();
  expect(
    screen.getByRole("dialog", { name: "New scan configuration" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Scan type")).toBeInTheDocument();
  expect(
    screen.getByRole("option", { name: "SAST — Code scanning" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("option", { name: "DAST — Website scanning" }),
  ).toBeInTheDocument();
  expect(
    screen.getByLabelText("Public GitHub repository URL"),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("combobox", { name: /repository/i }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("list")).not.toBeInTheDocument();
  expect(screen.queryByText("Add Git repository")).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText("Scan type"), "DAST");
  expect(screen.getByLabelText("Website URL")).toBeInTheDocument();
  expect(screen.getByRole("checkbox")).toBeInTheDocument();
  expect(
    screen.queryByLabelText("Public GitHub repository URL"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Save scan configuration" }),
  ).toBeInTheDocument();
});

it("keeps in-progress values when switching types and resets them on project change", async () => {
  const view = renderScans();
  await openCreateForm();
  await userEvent.type(screen.getByLabelText("Name"), "Alpha repo");
  await userEvent.selectOptions(screen.getByLabelText("Scan type"), "DAST");
  await userEvent.type(screen.getByLabelText("Name"), "Portal");
  await userEvent.selectOptions(screen.getByLabelText("Scan type"), "SAST");
  expect(screen.getByLabelText("Name")).toHaveValue("Alpha repo");
  view.rerender(
    <ProjectScans
      projectId="p2"
      repos={[]}
      profiles={[]}
      scanTypes={scanTypes}
      role={ownerRole}
      reload={vi.fn().mockResolvedValue(undefined)}
    />,
  );
  expect(
    screen.queryByRole("dialog", { name: "New scan configuration" }),
  ).not.toBeInTheDocument();
});

it("prevents a second save while the first request is pending", async () => {
  let finish: (value: ScanProfile) => void = () => undefined;
  vi.mocked(scansApi.createProfile).mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  renderScans();
  await openCreateForm();
  await userEvent.type(screen.getByLabelText("Name"), "Example");
  await userEvent.type(
    screen.getByLabelText("Public GitHub repository URL"),
    "https://github.com/org/example.git",
  );
  const save = screen.getByRole("button", { name: "Save scan configuration" });
  await userEvent.click(save);
  expect(save).toBeDisabled();
  await userEvent.click(save);
  expect(projectsApi.addRepository).toHaveBeenCalledOnce();
  finish(profile);
  await waitFor(() =>
    expect(screen.getByText("Scan configuration saved")).toBeInTheDocument(),
  );
});

it("opens Edit frequency for a duplicate source and sends a full PUT", async () => {
  vi.mocked(projectsApi.repositories).mockResolvedValue([repo]);
  vi.mocked(scansApi.profiles).mockResolvedValue([profile]);
  const reload = vi.fn().mockResolvedValue(undefined);
  renderScans({
    repos: [repo],
    profiles: [profile],
    reload,
  });
  await openCreateForm();
  await userEvent.type(screen.getByLabelText("Name"), "Example");
  await userEvent.type(
    screen.getByLabelText("Public GitHub repository URL"),
    "https://github.com/org/example.git",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Save scan configuration" }),
  );
  expect(
    await screen.findByText(/This source already has a scan configuration/),
  ).toBeInTheDocument();
  expect(scansApi.createProfile).not.toHaveBeenCalled();
  expect(
    screen.getByRole("dialog", { name: "Edit frequency" }),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(scansApi.updateProfile).toHaveBeenCalledWith(
    "p1",
    "prof-1",
    expect.objectContaining({
      scan_type: "SAST",
      name: "Example",
      repository_id: "repo-1",
      frequency: "DAILY",
      schedule_hour: 3,
      enabled: false,
      authorization_confirmed: false,
    }),
  );
});

it("does not block an unrelated profile while another run is queuing", async () => {
  const other: ScanProfile = {
    ...profile,
    id: "prof-2",
    name: "Other",
    repositoryId: "repo-2",
    frequency: "MANUAL",
  };
  let finish: (value: { requestId: string; status: string }) => void = () =>
    undefined;
  vi.mocked(scansApi.runProfile).mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  renderScans({ profiles: [profile, other] });
  await userEvent.click(screen.getAllByRole("button", { name: "Run now" })[0]);
  expect(screen.getByRole("button", { name: "Queuing…" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Run now" })).toBeEnabled();
  finish({ requestId: "req-1", status: "QUEUED" });
  await waitFor(() =>
    expect(screen.getByText(/Scan queued/)).toBeInTheDocument(),
  );
});

it("keeps Viewers from mutating a schedule", async () => {
  renderScans({ role: "VIEWER", profiles: [profile] });
  expect(
    screen.queryByRole("button", { name: "Add scan configuration" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Save scan configuration" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Run now" })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Edit frequency" }));
  expect(
    screen.queryByRole("button", { name: "Save changes" }),
  ).not.toBeInTheDocument();
});

it("applies the PUT response to the saved row and keeps Frequency updated on the list", async () => {
  const updated: ScanProfile = {
    ...profile,
    frequency: "WEEKLY",
    enabled: true,
    nextRunAt: "2026-10-12T03:00:00Z",
  };
  vi.mocked(scansApi.updateProfile).mockResolvedValue(updated);
  const onProfileUpdated = vi.fn();
  const reloadProfiles = vi.fn().mockResolvedValue([updated]);
  const view = renderScans({
    profiles: [profile],
    onProfileUpdated,
    reloadProfiles,
  });
  expect(screen.getByRole("cell", { name: "Daily" })).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "Paused" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Edit frequency" }));
  const weeklyDialog = screen.getByRole("dialog", { name: "Edit frequency" });
  await userEvent.selectOptions(
    within(weeklyDialog).getByLabelText("Frequency"),
    "WEEKLY",
  );
  await userEvent.click(
    within(weeklyDialog).getByRole("button", { name: "Save changes" }),
  );
  expect(scansApi.updateProfile).toHaveBeenCalledWith(
    "p1",
    "prof-1",
    expect.objectContaining({
      scan_type: "SAST",
      name: "Example",
      repository_id: "repo-1",
      frequency: "WEEKLY",
      schedule_hour: 3,
      schedule_day: 2,
      enabled: false,
      authorization_confirmed: false,
    }),
  );
  expect(onProfileUpdated).toHaveBeenCalledWith(updated);
  expect(screen.getByText("Frequency updated")).toBeInTheDocument();
  expect(
    screen
      .getByRole("heading", { name: "Saved scan configurations" })
      .closest("section"),
  ).toHaveTextContent("Frequency updated");
  view.rerender(
    <ProjectScans
      projectId="p1"
      repos={[repo]}
      profiles={[updated]}
      scanTypes={scanTypes}
      role={ownerRole}
      reload={vi.fn()}
      reloadProfiles={reloadProfiles}
      onProfileUpdated={onProfileUpdated}
    />,
  );
  expect(screen.getByRole("cell", { name: "Weekly" })).toBeInTheDocument();
  expect(screen.getByText(/Tuesday · 03:00 UTC/)).toBeInTheDocument();
});

it("keeps the acknowledged write when the following refresh fails", async () => {
  const updated: ScanProfile = {
    ...profile,
    frequency: "DAILY",
    enabled: true,
  };
  vi.mocked(scansApi.updateProfile).mockResolvedValue(updated);
  const reloadProfiles = vi.fn().mockRejectedValue(new Error("offline"));
  const onProfileUpdated = vi.fn();
  renderScans({
    profiles: [{ ...profile, frequency: "MANUAL" }],
    reloadProfiles,
    onProfileUpdated,
  });
  await userEvent.click(screen.getByRole("button", { name: "Edit frequency" }));
  const dailyDialog = screen.getByRole("dialog", { name: "Edit frequency" });
  await userEvent.selectOptions(
    within(dailyDialog).getByLabelText("Frequency"),
    "DAILY",
  );
  await userEvent.click(
    within(dailyDialog).getByRole("button", { name: "Save changes" }),
  );
  expect(onProfileUpdated).toHaveBeenCalledWith(updated);
  expect(
    await screen.findByText(/Frequency updated; couldn't refresh/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Refresh list" }),
  ).toBeInTheDocument();
});

it("surfaces a refresh that contradicts the write response", async () => {
  const updated: ScanProfile = {
    ...profile,
    frequency: "DAILY",
    enabled: true,
  };
  vi.mocked(scansApi.updateProfile).mockResolvedValue(updated);
  const reloadProfiles = vi
    .fn()
    .mockResolvedValue([{ ...profile, frequency: "MANUAL", enabled: true }]);
  renderScans({
    profiles: [{ ...profile, frequency: "MANUAL" }],
    reloadProfiles,
    onProfileUpdated: vi.fn(),
  });
  await userEvent.click(screen.getByRole("button", { name: "Edit frequency" }));
  const differDialog = screen.getByRole("dialog", { name: "Edit frequency" });
  await userEvent.selectOptions(
    within(differDialog).getByLabelText("Frequency"),
    "DAILY",
  );
  await userEvent.click(
    within(differDialog).getByRole("button", { name: "Save changes" }),
  );
  expect(
    await screen.findByText(/refreshed server value differs/),
  ).toBeInTheDocument();
});

it("does not let an older same-project read replace a newer mutation", async () => {
  const updated: ScanProfile = {
    ...profile,
    frequency: "WEEKLY",
    scheduleHour: 2,
    scheduleDay: 1,
    enabled: true,
  };
  let finishRefresh: (value: ScanProfile[]) => void = () => undefined;
  vi.mocked(scansApi.updateProfile).mockResolvedValue(updated);
  const reloadProfiles = vi.fn().mockImplementation(
    () =>
      new Promise<ScanProfile[]>((resolve) => {
        finishRefresh = resolve;
      }),
  );
  const onProfileUpdated = vi.fn();
  const view = renderScans({
    profiles: [profile],
    reloadProfiles,
    onProfileUpdated,
  });
  await userEvent.click(screen.getByRole("button", { name: "Edit frequency" }));
  const raceDialog = screen.getByRole("dialog", { name: "Edit frequency" });
  await userEvent.selectOptions(
    within(raceDialog).getByLabelText("Frequency"),
    "WEEKLY",
  );
  await userEvent.click(
    within(raceDialog).getByRole("button", { name: "Save changes" }),
  );
  expect(onProfileUpdated).toHaveBeenCalledWith(updated);
  view.rerender(
    <ProjectScans
      projectId="p1"
      repos={[repo]}
      profiles={[updated]}
      scanTypes={scanTypes}
      role={ownerRole}
      reload={vi.fn()}
      reloadProfiles={reloadProfiles}
      onProfileUpdated={onProfileUpdated}
    />,
  );
  finishRefresh([profile]);
  await waitFor(() => expect(reloadProfiles).toHaveBeenCalled());
  expect(screen.getByRole("cell", { name: "Weekly" })).toBeInTheDocument();
});

it("reports a saved configuration when the following refresh fails", async () => {
  renderScans({
    reload: vi.fn().mockRejectedValue(new Error("offline")),
  });
  await openCreateForm();
  await userEvent.type(screen.getByLabelText("Name"), "Example");
  await userEvent.type(
    screen.getByLabelText("Public GitHub repository URL"),
    "https://github.com/org/example.git",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Save scan configuration" }),
  );
  expect(
    await screen.findByText(/Scan configuration saved; couldn't refresh/),
  ).toBeInTheDocument();
  expect(scansApi.createProfile).toHaveBeenCalledOnce();
  expect(
    screen.getByRole("button", { name: "Refresh list" }),
  ).toBeInTheDocument();
});
