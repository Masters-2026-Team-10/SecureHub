import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { ProjectScans } from "../../src/features/scans/ScansPage";
import { projectsApi } from "../../src/api/endpoints/projects";
import { scansApi } from "../../src/api/endpoints/scans";
import type { ScanProfile } from "../../src/features/scans/scan.types";
import type { ProjectRole } from "../../src/types/domain";
import { ToastProvider } from "../../src/components/Toaster";

const ownerRole: ProjectRole = "OWNER";

vi.mock("../../src/api/endpoints/projects", () => ({
  projectsApi: {
    repositories: vi.fn(),
    addRepository: vi.fn(),
    repositoryDefaultBranch: vi.fn(),
    updateRepositoryBranch: vi.fn(),
  },
}));
vi.mock("../../src/api/endpoints/scans", () => ({
  scansApi: {
    profiles: vi.fn(),
    createProfile: vi.fn(),
    updateProfile: vi.fn(),
    deleteProfile: vi.fn(),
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
  branch: "main",
  frequency: "DAILY",
  enabled: false,
  scheduleHour: 3,
  scheduleDay: 2,
  authorizationConfirmed: false,
  nextRunAt: null,
};

const repo = {
  id: "repo-1",
  name: "org/example",
  cloneUrl: "https://github.com/org/example.git",
  defaultBranch: "main",
};

beforeEach(() => {
  vi.mocked(projectsApi.repositories).mockReset().mockResolvedValue([]);
  vi.mocked(projectsApi.addRepository).mockReset().mockResolvedValue(repo);
  vi.mocked(projectsApi.repositoryDefaultBranch)
    .mockReset()
    .mockResolvedValue({ defaultBranch: "main" });
  vi.mocked(projectsApi.updateRepositoryBranch)
    .mockReset()
    .mockResolvedValue(repo);
  vi.mocked(scansApi.profiles).mockReset().mockResolvedValue([]);
  vi.mocked(scansApi.createProfile).mockReset().mockResolvedValue(profile);
  vi.mocked(scansApi.updateProfile).mockReset().mockResolvedValue(profile);
  vi.mocked(scansApi.deleteProfile).mockReset().mockResolvedValue(undefined);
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
    { wrapper: ToastProvider },
  );
}

async function openCreateForm() {
  await userEvent.click(
    screen.getByRole("button", { name: "Add configuration" }),
  );
}

it("shows the SAST configuration name separately from its repository and branch", () => {
  renderScans({ repos: [repo], profiles: [profile] });

  expect(screen.getByText("Example")).toBeInTheDocument();
  expect(screen.getByText("org/example · branch: main")).toBeInTheDocument();
});

it("keeps the DAST target visible even when it matches the configuration name", () => {
  const target = "https://example.com";
  renderScans({
    profiles: [
      {
        ...profile,
        scanType: "DAST",
        name: target,
        targetUrl: target,
        repositoryId: undefined,
      },
    ],
  });

  expect(screen.getAllByText(target)).toHaveLength(2);
});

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

it("fills the branch GitHub reports for a public repository", async () => {
  vi.mocked(projectsApi.repositoryDefaultBranch).mockResolvedValue({
    defaultBranch: "master",
  });
  renderScans();
  await openCreateForm();
  await userEvent.type(
    screen.getByLabelText("Public GitHub repository URL"),
    "https://github.com/org/example.git",
  );
  expect(
    await screen.findByText("GitHub reports the default branch as master."),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Branch")).toHaveValue("master");
});

it("keeps in-progress values when switching types and resets them on project change", async () => {
  const view = renderScans();
  await openCreateForm();
  await userEvent.type(
    screen.getByLabelText("Configuration name"),
    "Alpha repo",
  );
  await userEvent.selectOptions(screen.getByLabelText("Scan type"), "DAST");
  await userEvent.type(screen.getByLabelText("Configuration name"), "Portal");
  await userEvent.selectOptions(screen.getByLabelText("Scan type"), "SAST");
  expect(screen.getByLabelText("Configuration name")).toHaveValue("Alpha repo");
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
  await userEvent.type(screen.getByLabelText("Configuration name"), "Example");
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

it("adds a second configuration for the same Git link and edits its branch independently", async () => {
  const second: ScanProfile = {
    ...profile,
    id: "prof-2",
    name: "Release scan",
    branch: "release",
    frequency: "WEEKLY",
  };
  let profiles = [profile];
  vi.mocked(projectsApi.repositories).mockResolvedValue([repo]);
  vi.mocked(scansApi.createProfile).mockImplementation(async () => {
    profiles = [...profiles, second];
    return second;
  });
  vi.mocked(scansApi.updateProfile).mockImplementation(async (_, id, input) => {
    const updated = { ...second, id, branch: input.branch };
    profiles = profiles.map((item) => (item.id === id ? updated : item));
    return updated;
  });
  const props = { projectId: "p1", repos: [repo], scanTypes, role: ownerRole };
  const reload = vi.fn(async () => {
    view.rerender(
      <ProjectScans {...props} profiles={profiles} reload={reload} />,
    );
  });
  const view = renderScans({ ...props, profiles, reload });
  await openCreateForm();
  fireEvent.change(screen.getByLabelText("Configuration name"), {
    target: { value: second.name },
  });
  fireEvent.change(screen.getByLabelText("Public GitHub repository URL"), {
    target: { value: repo.cloneUrl },
  });
  fireEvent.change(screen.getByLabelText("Branch"), {
    target: { value: "release" },
  });
  await userEvent.selectOptions(screen.getByLabelText("Frequency"), "WEEKLY");
  await userEvent.click(
    screen.getByRole("button", { name: "Save scan configuration" }),
  );

  expect(await screen.findByText("Branch release")).toBeInTheDocument();
  expect(screen.getByText("Branch main")).toBeInTheDocument();
  expect(scansApi.createProfile).toHaveBeenCalledWith(
    "p1",
    expect.objectContaining({
      repository_id: repo.id,
      branch: "release",
      frequency: "WEEKLY",
    }),
  );
  expect(projectsApi.addRepository).not.toHaveBeenCalled();

  await userEvent.click(
    screen.getByRole("button", { name: "Edit Release scan" }),
  );
  const dialog = screen.getByRole("dialog", {
    name: "Edit scan configuration",
  });
  const branch = within(dialog).getByLabelText("Branch");
  expect(branch).toHaveValue("release");
  fireEvent.change(branch, { target: { value: "release/next" } });
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Save changes" }),
  );

  expect(await screen.findByText("Branch release/next")).toBeInTheDocument();
  expect(scansApi.updateProfile).toHaveBeenCalledExactlyOnceWith(
    "p1",
    second.id,
    expect.objectContaining({
      repository_id: repo.id,
      branch: "release/next",
      frequency: "WEEKLY",
    }),
  );
  expect(projectsApi.updateRepositoryBranch).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Edit Example" }));
  expect(screen.getByLabelText("Branch")).toHaveValue("main");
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
  const runButton = screen.getByRole("button", {
    name: "Run now for Example",
  });
  expect(runButton).toHaveAttribute("title", "Run now for Example");
  expect(runButton).not.toHaveTextContent("Run now");
  await userEvent.click(runButton);
  expect(
    screen.getByRole("button", { name: "Queuing scan for Example" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Run now for Other" }),
  ).toBeEnabled();
  finish({ requestId: "req-1", status: "QUEUED" });
  await waitFor(() =>
    expect(screen.getByText(/Scan queued/)).toBeInTheDocument(),
  );
});

it("keeps Viewers from mutating a schedule", async () => {
  renderScans({ role: "VIEWER", profiles: [profile] });
  expect(
    screen.queryByRole("button", { name: "Add configuration" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Save scan configuration" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Run now for Example" }),
  ).toBeDisabled();
  expect(screen.getByRole("button", { name: "Edit Example" })).toBeDisabled();
});

it("offers one edit action per row; frequency is changed in the edit form", async () => {
  renderScans({ repos: [repo], profiles: [profile] });
  expect(
    screen.queryByRole("button", { name: "Edit frequency" }),
  ).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Edit Example" }));
  const dialog = screen.getByRole("dialog", {
    name: "Edit scan configuration",
  });
  expect(within(dialog).getByLabelText("Frequency")).toHaveValue("DAILY");
});

it("confirms and deletes a saved scan configuration", async () => {
  const reload = vi.fn().mockResolvedValue(undefined);
  renderScans({ profiles: [profile], repos: [repo], reload });

  await userEvent.click(screen.getByRole("button", { name: "Delete Example" }));
  expect(
    screen.getByRole("dialog", { name: "Delete scan configuration" }),
  ).toBeInTheDocument();
  expect(scansApi.deleteProfile).not.toHaveBeenCalled();

  await userEvent.click(
    screen.getByRole("button", { name: "Delete configuration" }),
  );

  await waitFor(() =>
    expect(scansApi.deleteProfile).toHaveBeenCalledWith("p1", "prof-1"),
  );
  expect(reload).toHaveBeenCalled();
  expect(screen.getByText("Scan configuration deleted")).toBeInTheDocument();
});

it("does not expose deletion to viewers", () => {
  renderScans({ profiles: [profile], role: "VIEWER" });
  expect(
    screen.queryByRole("button", { name: "Delete Example" }),
  ).not.toBeInTheDocument();
});

it("keeps the configuration visible when deletion fails", async () => {
  vi.mocked(scansApi.deleteProfile).mockRejectedValueOnce(
    new Error("delete failed"),
  );
  renderScans({ profiles: [profile] });

  await userEvent.click(screen.getByRole("button", { name: "Delete Example" }));
  await userEvent.click(
    screen.getByRole("button", { name: "Delete configuration" }),
  );

  expect(await screen.findByText("delete failed")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Delete Example" }),
  ).toBeInTheDocument();
});

it("applies the PUT response to the saved row after editing the frequency", async () => {
  const updated: ScanProfile = {
    ...profile,
    frequency: "WEEKLY",
    enabled: true,
    nextRunAt: "2026-10-12T03:00:00Z",
  };
  vi.mocked(scansApi.updateProfile).mockResolvedValue(updated);
  const onProfileUpdated = vi.fn();
  const view = renderScans({
    repos: [repo],
    profiles: [profile],
    onProfileUpdated,
  });
  expect(screen.getByRole("cell", { name: "Paused" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Edit Example" }));
  const dialog = screen.getByRole("dialog", {
    name: "Edit scan configuration",
  });
  await userEvent.selectOptions(
    within(dialog).getByLabelText("Frequency"),
    "WEEKLY",
  );
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Save changes" }),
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
      authorization_confirmed: false,
    }),
  );
  expect(onProfileUpdated).toHaveBeenCalledWith(updated);
  expect(
    await screen.findByText("Scan configuration updated"),
  ).toBeInTheDocument();
  view.rerender(
    <ProjectScans
      projectId="p1"
      repos={[repo]}
      profiles={[updated]}
      scanTypes={scanTypes}
      role={ownerRole}
      reload={vi.fn()}
      onProfileUpdated={onProfileUpdated}
    />,
  );
  expect(screen.getByRole("cell", { name: /Weekly/ })).toBeInTheDocument();
  expect(screen.getByText(/Tuesday · 03:00 UTC/)).toBeInTheDocument();
});

it("keeps the saved branch when editing and reopening a configuration", async () => {
  vi.mocked(projectsApi.repositoryDefaultBranch).mockResolvedValue({
    defaultBranch: "master",
  });
  renderScans({ repos: [repo], profiles: [{ ...profile, branch: "release" }] });
  await userEvent.click(screen.getByRole("button", { name: "Edit Example" }));
  const dialog = screen.getByRole("dialog", {
    name: "Edit scan configuration",
  });
  expect(within(dialog).getByLabelText("Branch")).toHaveValue("release");
  await userEvent.clear(within(dialog).getByLabelText("Branch"));
  await userEvent.type(within(dialog).getByLabelText("Branch"), "unsaved");
  await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  await userEvent.click(screen.getByRole("button", { name: "Edit Example" }));
  expect(screen.getByLabelText("Branch")).toHaveValue("release");
  expect(projectsApi.repositoryDefaultBranch).not.toHaveBeenCalled();
});

it("repoints only the edited configuration to an already connected GitHub URL", async () => {
  const destination = {
    ...repo,
    id: "repo-2",
    name: "Destination",
    cloneUrl: "https://github.com/org/destination.git",
  };
  const sibling = {
    ...profile,
    id: "prof-2",
    name: "Sibling",
    branch: "release",
  };
  const updated = {
    ...profile,
    repositoryId: destination.id,
    branch: "develop",
  };
  const props = {
    projectId: "p1",
    repos: [repo, destination],
    scanTypes,
    role: ownerRole,
  };
  const reload = vi.fn(async () => {
    view.rerender(
      <ProjectScans {...props} profiles={[updated, sibling]} reload={reload} />,
    );
  });
  const view = renderScans({ ...props, profiles: [profile, sibling], reload });
  vi.mocked(projectsApi.repositories).mockResolvedValue(props.repos);
  vi.mocked(projectsApi.repositoryDefaultBranch).mockResolvedValue({
    defaultBranch: "develop",
  });
  vi.mocked(scansApi.updateProfile).mockResolvedValue(updated);

  await userEvent.click(screen.getByRole("button", { name: "Edit Example" }));
  const url = screen.getByLabelText("Public GitHub repository URL");
  const branch = screen.getByLabelText("Branch");
  const save = screen.getByRole("button", { name: "Save changes" });

  fireEvent.change(url, { target: { value: "https://example.com/repo.git" } });
  await userEvent.click(save);
  expect(url).toHaveAttribute("aria-invalid", "true");
  expect(scansApi.updateProfile).not.toHaveBeenCalled();

  fireEvent.change(url, { target: { value: destination.cloneUrl } });
  expect(branch).toHaveValue("");
  await waitFor(() => expect(branch).toHaveValue("develop"));
  fireEvent.change(url, { target: { value: repo.cloneUrl } });
  expect(branch).toHaveValue("main");
  fireEvent.change(url, { target: { value: destination.cloneUrl } });
  await waitFor(() => expect(branch).toHaveValue("develop"));
  await userEvent.click(save);

  expect(scansApi.updateProfile).toHaveBeenCalledExactlyOnceWith(
    "p1",
    profile.id,
    expect.objectContaining({
      repository_id: destination.id,
      branch: "develop",
      frequency: "DAILY",
      schedule_hour: 3,
      enabled: false,
    }),
  );
  expect(projectsApi.addRepository).not.toHaveBeenCalled();
  expect(projectsApi.updateRepositoryBranch).not.toHaveBeenCalled();
  expect(scansApi.createProfile).not.toHaveBeenCalled();
  await screen.findByText("Scan configuration updated");

  await userEvent.click(screen.getByRole("button", { name: "Edit Example" }));
  expect(screen.getByLabelText("Public GitHub repository URL")).toHaveValue(
    destination.cloneUrl,
  );
  expect(screen.getByLabelText("Branch")).toHaveValue("develop");
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  await userEvent.click(screen.getByRole("button", { name: "Edit Sibling" }));
  expect(screen.getByLabelText("Public GitHub repository URL")).toHaveValue(
    repo.cloneUrl,
  );
  expect(screen.getByLabelText("Branch")).toHaveValue("release");
});

it("keeps a manually entered branch and reuses a newly registered repository on retry", async () => {
  const destination = {
    ...repo,
    id: "repo-2",
    cloneUrl: "https://github.com/org/new-repo.git",
  };
  let finishLookup: (value: { defaultBranch: string }) => void = () =>
    undefined;
  vi.mocked(projectsApi.repositoryDefaultBranch).mockReturnValue(
    new Promise((resolve) => {
      finishLookup = resolve;
    }),
  );
  vi.mocked(projectsApi.repositories)
    .mockResolvedValueOnce([repo])
    .mockResolvedValue([repo, destination]);
  vi.mocked(projectsApi.addRepository).mockResolvedValue(destination);
  vi.mocked(scansApi.updateProfile)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({
      ...profile,
      repositoryId: destination.id,
      branch: "release",
    });

  renderScans({ repos: [repo], profiles: [profile] });
  await userEvent.click(screen.getByRole("button", { name: "Edit Example" }));
  const url = screen.getByLabelText("Public GitHub repository URL");
  const branch = screen.getByLabelText("Branch");
  const save = screen.getByRole("button", { name: "Save changes" });
  fireEvent.change(url, { target: { value: destination.cloneUrl } });
  fireEvent.change(branch, { target: { value: "release" } });
  await waitFor(() =>
    expect(projectsApi.repositoryDefaultBranch).toHaveBeenCalledOnce(),
  );
  await act(async () => finishLookup({ defaultBranch: "develop" }));
  expect(branch).toHaveValue("release");

  await userEvent.click(save);
  expect(
    await screen.findByText(
      /Repository added. The configuration could not be updated/,
    ),
  ).toBeInTheDocument();
  expect(url).toHaveValue(destination.cloneUrl);
  expect(branch).toHaveValue("release");
  await userEvent.click(save);
  expect(
    await screen.findByText("Scan configuration updated"),
  ).toBeInTheDocument();
  expect(projectsApi.addRepository).toHaveBeenCalledExactlyOnceWith("p1", {
    clone_url: destination.cloneUrl,
    default_branch: "release",
  });
  expect(scansApi.updateProfile).toHaveBeenCalledTimes(2);
  expect(scansApi.updateProfile).toHaveBeenLastCalledWith(
    "p1",
    profile.id,
    expect.objectContaining({
      repository_id: destination.id,
      branch: "release",
    }),
  );
});

it("reports a saved configuration when the following refresh fails", async () => {
  renderScans({
    reload: vi.fn().mockRejectedValue(new Error("offline")),
  });
  await openCreateForm();
  await userEvent.type(screen.getByLabelText("Configuration name"), "Example");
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

it("hides the run confirmation after one minute", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderScans({ profiles: [profile] });
    await user.click(
      screen.getByRole("button", { name: "Run now for Example" }),
    );
    expect(await screen.findByText(/Scan queued/)).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.queryByText(/Scan queued/)).not.toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});
