import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { Settings } from "../../src/features/settings/SettingsPage";
import { projectsApi } from "../../src/api/endpoints/projects";

vi.mock("../../src/api/endpoints/projects", () => ({
  projectsApi: {
    members: vi.fn(),
    updateMember: vi.fn(),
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
