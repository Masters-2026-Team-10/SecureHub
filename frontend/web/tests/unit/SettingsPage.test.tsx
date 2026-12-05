import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { Settings } from "../../src/features/settings/SettingsPage";
import { projectsApi } from "../../src/api/endpoints/projects";
import { ToastProvider } from "../../src/components/Toaster";
import type { Project } from "../../src/types/domain";

vi.mock("../../src/api/endpoints/projects", () => ({
  projectsApi: {
    members: vi.fn(),
    updateMember: vi.fn(),
    removeMember: vi.fn(),
    invite: vi.fn(),
  },
}));

const projects = [
  { id: "p1", name: "Alpha", role: "OWNER" as const },
  { id: "p2", name: "Beta", role: "VIEWER" as const },
];

function renderSettings(search = "", api = vi.fn().mockResolvedValue({})) {
  return render(
    <MemoryRouter initialEntries={[`/projects/p1/settings${search}`]}>
      <Settings
        projectId="p1"
        project={projects[0]}
        projects={projects}
        notifications={{
          preferences: {
            inApp: true,
            telegram: false,
            scanCompleted: true,
            highFindings: true,
          },
          notifications: [],
        }}
        telegram={{ configured: true, connected: false }}
        callerEmail="owner@example.test"
        api={api}
        reload={vi.fn().mockResolvedValue(undefined)}
        onChooseProject={vi.fn()}
      />
    </MemoryRouter>,
  );
}

it("lists visible people and restricts role edits to owned projects", async () => {
  vi.mocked(projectsApi.members).mockImplementation(async () => ({
    members: [
      {
        id: "u-ada",
        email: "ada@example.test",
        displayName: "Ada Lovelace",
        role: "EDITOR" as const,
      },
    ],
    invitations: [],
  }));
  vi.mocked(projectsApi.updateMember).mockResolvedValue({ saved: true });
  renderSettings();
  expect(
    await screen.findByRole("button", { name: "Ada Lovelace" }),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText(/AI provider/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Selected provider/)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Ada Lovelace" }));
  expect(screen.getByText(/Visible project access only/)).toBeInTheDocument();
  expect(screen.getByLabelText("Role in Alpha")).toBeEnabled();
  expect(screen.getByText("EDITOR", { selector: "td" })).toBeInTheDocument();
  await userEvent.selectOptions(
    screen.getByLabelText("Role in Alpha"),
    "VIEWER",
  );
  await waitFor(() =>
    expect(projectsApi.updateMember).toHaveBeenCalledWith(
      "p1",
      "u-ada",
      "VIEWER",
    ),
  );
  expect(screen.getByText(/Change an existing role here/)).toBeInTheDocument();
});

it("lets an owner add someone to the current project by email", async () => {
  vi.mocked(projectsApi.members).mockResolvedValue({
    members: [],
    invitations: [],
  });
  vi.mocked(projectsApi.invite).mockResolvedValue({
    accepted: true,
    temporaryPassword: null,
  });
  renderSettings();
  await userEvent.click(screen.getByRole("button", { name: "Add person" }));
  await userEvent.type(screen.getByLabelText("Email"), "ada@example.test");
  await userEvent.selectOptions(
    screen.getByLabelText("Invitation role"),
    "EDITOR",
  );
  await userEvent.click(screen.getByRole("button", { name: "Add to project" }));
  await waitFor(() =>
    expect(projectsApi.invite).toHaveBeenCalledWith("p1", {
      email: "ada@example.test",
      role: "EDITOR",
    }),
  );
});

it("does not infer edit rights from the selected user's role", async () => {
  vi.mocked(projectsApi.members).mockImplementation(async (id: string) => ({
    members: [
      {
        id: id === "p1" ? "u-self" : "u-ada",
        email: id === "p1" ? "owner@example.test" : "ada@example.test",
        displayName: id === "p1" ? "Owner" : "Ada Lovelace",
        role: "OWNER" as const,
      },
    ],
    invitations: [],
  }));
  renderSettings();
  await userEvent.click(
    await screen.findByRole("button", { name: "Ada Lovelace" }),
  );
  expect(screen.getByText("OWNER", { selector: "td" })).toBeInTheDocument();
  expect(screen.queryByLabelText("Role in Beta")).not.toBeInTheDocument();
});

it("reloads notification preferences when the project scope changes", async () => {
  const onChooseProject = vi.fn();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(
    <MemoryRouter
      initialEntries={["/projects/p1/settings?section=notifications"]}
    >
      <Settings
        projectId="p1"
        project={projects[0]}
        projects={projects}
        notifications={{
          preferences: { inApp: true },
          notifications: [],
        }}
        telegram={{ configured: true, connected: true, username: "ada" }}
        callerEmail="owner@example.test"
        api={vi.fn()}
        reload={vi.fn()}
        onChooseProject={onChooseProject}
      />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("heading", { name: "Notification preferences" }),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByLabelText("In-app notifications"));
  await userEvent.selectOptions(
    screen.getByLabelText("Notification project"),
    "p2",
  );
  expect(confirm).toHaveBeenCalled();
  expect(onChooseProject).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  await userEvent.selectOptions(
    screen.getByLabelText("Notification project"),
    "p2",
  );
  expect(onChooseProject).toHaveBeenCalledWith("p2");
});

function renderUsers(project: Project, visibleProjects: Project[]) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/projects/${project.id}/settings`]}>
        <Settings
          projectId={project.id}
          project={project}
          projects={visibleProjects}
          notifications={{ preferences: {}, notifications: [] }}
          telegram={{ configured: true, connected: false }}
          callerEmail="owner@example.test"
          api={vi.fn()}
          reload={vi.fn().mockResolvedValue(undefined)}
          onChooseProject={vi.fn()}
        />
      </MemoryRouter>
    </ToastProvider>,
  );
}

it("lets an owner add someone to an owned project while viewing another one", async () => {
  vi.mocked(projectsApi.members).mockResolvedValue({
    members: [],
    invitations: [],
  });
  vi.mocked(projectsApi.invite).mockReset().mockResolvedValue({
    accepted: true,
  });
  renderUsers(projects[1], projects);
  await userEvent.click(screen.getByRole("button", { name: "Add person" }));
  expect(screen.getByRole("checkbox", { name: "Alpha" })).toBeChecked();
  expect(
    screen.queryByRole("checkbox", { name: "Beta" }),
  ).not.toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Email"), "ada@example.test");
  await userEvent.click(screen.getByRole("button", { name: "Add to project" }));
  await waitFor(() =>
    expect(projectsApi.invite).toHaveBeenCalledWith("p1", {
      email: "ada@example.test",
      role: "VIEWER",
    }),
  );
  expect(projectsApi.invite).toHaveBeenCalledTimes(1);
});

it("adds one person to several owned projects and reports pending access", async () => {
  const owned: Project[] = [
    { id: "p1", name: "Alpha", role: "OWNER" },
    { id: "p3", name: "Gamma", role: "OWNER" },
  ];
  vi.mocked(projectsApi.members).mockResolvedValue({
    members: [],
    invitations: [],
  });
  vi.mocked(projectsApi.invite)
    .mockReset()
    .mockImplementation(async (projectId) =>
      projectId === "p1"
        ? { accepted: true }
        : { accepted: false, warning: "Access starts after sign-in." },
    );
  renderUsers(owned[0], owned);
  await userEvent.click(screen.getByRole("button", { name: "Add person" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Gamma" }));
  await userEvent.type(screen.getByLabelText("Email"), "ada@example.test");
  await userEvent.click(screen.getByRole("button", { name: "Add to project" }));
  await waitFor(() => expect(projectsApi.invite).toHaveBeenCalledTimes(2));
  expect(projectsApi.invite).toHaveBeenCalledWith("p3", {
    email: "ada@example.test",
    role: "VIEWER",
  });
  expect(
    await screen.findByText(/ada@example.test now has VIEWER access on Alpha/),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Invitation pending for ada@example.test on Gamma/),
  ).toBeInTheDocument();
});

it("hides Add person when the caller owns no projects", async () => {
  const viewerOnly: Project[] = [{ id: "p2", name: "Beta", role: "VIEWER" }];
  vi.mocked(projectsApi.members).mockResolvedValue({
    members: [],
    invitations: [],
  });
  renderUsers(viewerOnly[0], viewerOnly);
  expect(
    screen.queryByRole("button", { name: "Add person" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/You do not own any projects/)).toBeInTheDocument();
});

it("shows invited people as pending and offers their missing owned projects", async () => {
  const owned: Project[] = [
    { id: "p1", name: "Alpha", role: "OWNER" },
    { id: "p3", name: "Gamma", role: "OWNER" },
  ];
  vi.mocked(projectsApi.members).mockImplementation(async (id: string) => ({
    members: [],
    invitations:
      id === "p1"
        ? [
            {
              id: "i1",
              email: "new@example.test",
              role: "EDITOR" as const,
              expiresAt: "2999-01-01T00:00:00Z",
              acceptedAt: null,
            },
          ]
        : [],
  }));
  renderUsers(owned[0], owned);
  await userEvent.click(
    await screen.findByRole("button", { name: "new@example.test" }),
  );
  expect(screen.getByText("EDITOR (pending)")).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Add to another project" }),
  );
  expect(screen.getByLabelText("Email")).toHaveValue("new@example.test");
  expect(screen.getByRole("checkbox", { name: "Gamma" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Alpha" })).not.toBeChecked();
});

it("retries only the projects that failed after a partial failure", async () => {
  const owned: Project[] = [
    { id: "p1", name: "Alpha", role: "OWNER" },
    { id: "p3", name: "Gamma", role: "OWNER" },
  ];
  vi.mocked(projectsApi.members).mockResolvedValue({
    members: [],
    invitations: [],
  });
  vi.mocked(projectsApi.invite)
    .mockReset()
    .mockImplementation(async (projectId) => {
      if (projectId === "p3") throw new Error("Service unavailable");
      return { accepted: true };
    });
  renderUsers(owned[0], owned);
  await userEvent.click(screen.getByRole("button", { name: "Add person" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Gamma" }));
  await userEvent.type(screen.getByLabelText("Email"), "ada@example.test");
  await userEvent.click(screen.getByRole("button", { name: "Add to project" }));
  await waitFor(() =>
    expect(screen.getByRole("checkbox", { name: "Alpha" })).not.toBeChecked(),
  );
  expect(screen.getByRole("checkbox", { name: "Gamma" })).toBeChecked();
  expect(screen.getByLabelText("Email")).toHaveValue("ada@example.test");
  expect(projectsApi.invite).toHaveBeenCalledTimes(2);
  await userEvent.click(screen.getByRole("button", { name: "Add to project" }));
  await waitFor(() => expect(projectsApi.invite).toHaveBeenCalledTimes(3));
  expect(projectsApi.invite).toHaveBeenLastCalledWith("p3", {
    email: "ada@example.test",
    role: "VIEWER",
  });
});

it("keeps the one-time password visible when retrying a failed project", async () => {
  const owned: Project[] = [
    { id: "p1", name: "Alpha", role: "OWNER" },
    { id: "p3", name: "Gamma", role: "OWNER" },
  ];
  vi.mocked(projectsApi.members).mockResolvedValue({
    members: [],
    invitations: [],
  });
  let gammaFails = true;
  vi.mocked(projectsApi.invite)
    .mockReset()
    .mockImplementation(async (projectId) => {
      if (projectId === "p1") {
        return { accepted: true, temporaryPassword: "one-time-secret" };
      }
      if (gammaFails) throw new Error("Service unavailable");
      return { accepted: true, temporaryPassword: null };
    });
  renderUsers(owned[0], owned);
  await userEvent.click(screen.getByRole("button", { name: "Add person" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Gamma" }));
  await userEvent.type(screen.getByLabelText("Email"), "new@example.test");
  await userEvent.click(screen.getByRole("button", { name: "Add to project" }));
  expect(
    (await screen.findAllByText(/One-time password: one-time-secret/)).length,
  ).toBeGreaterThan(0);
  gammaFails = false;
  await userEvent.click(screen.getByRole("button", { name: "Add to project" }));
  await waitFor(() => expect(projectsApi.invite).toHaveBeenCalledTimes(3));
  expect(
    (await screen.findAllByText(/One-time password: one-time-secret/)).length,
  ).toBeGreaterThan(0);
});

it("lets the owner dismiss the one-time password after copying it", async () => {
  const owned: Project[] = [{ id: "p1", name: "Alpha", role: "OWNER" }];
  vi.mocked(projectsApi.members).mockResolvedValue({
    members: [],
    invitations: [],
  });
  vi.mocked(projectsApi.invite).mockReset().mockResolvedValue({
    accepted: true,
    temporaryPassword: "one-time-secret",
  });
  renderUsers(owned[0], owned);
  await userEvent.click(screen.getByRole("button", { name: "Add person" }));
  await userEvent.type(screen.getByLabelText("Email"), "new@example.test");
  await userEvent.click(screen.getByRole("button", { name: "Add to project" }));
  expect(
    (await screen.findAllByText(/One-time password: one-time-secret/)).length,
  ).toBeGreaterThan(0);
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(
    screen.queryByText(/One-time password: one-time-secret/),
  ).not.toBeInTheDocument();
});

it("lets an owner remove someone from an owned project after confirming", async () => {
  vi.mocked(projectsApi.members).mockImplementation(async () => ({
    members: [
      {
        id: "u-ada",
        email: "ada@example.test",
        displayName: "Ada Lovelace",
        role: "EDITOR" as const,
      },
    ],
    invitations: [],
  }));
  vi.mocked(projectsApi.removeMember).mockResolvedValue(undefined);
  renderUsers(projects[0], projects);
  await userEvent.click(
    await screen.findByRole("button", { name: "Ada Lovelace" }),
  );
  expect(
    screen.queryByRole("button", { name: "Remove from Beta" }),
  ).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Remove from Alpha" }),
  );
  expect(projectsApi.removeMember).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm removal" }),
  );
  await waitFor(() =>
    expect(projectsApi.removeMember).toHaveBeenCalledWith("p1", "u-ada"),
  );
  expect(
    await screen.findByText("ada@example.test no longer has access to Alpha."),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("Role in Alpha")).not.toBeInTheDocument();
});

it("never offers an owner to remove their own access", async () => {
  vi.mocked(projectsApi.members).mockImplementation(async () => ({
    members: [
      {
        id: "u-self",
        email: "owner@example.test",
        displayName: "Owner",
        role: "OWNER" as const,
      },
    ],
    invitations: [],
  }));
  renderSettings();
  await userEvent.click(await screen.findByRole("button", { name: "Owner" }));
  expect(screen.getByLabelText("Role in Alpha")).toBeDisabled();
  expect(
    screen.queryByRole("button", { name: /^Remove from/ }),
  ).not.toBeInTheDocument();
});
