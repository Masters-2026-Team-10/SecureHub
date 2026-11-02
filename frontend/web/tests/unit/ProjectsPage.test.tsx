import type { ComponentProps } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectsPage } from "../../src/features/projects/ProjectsPage";
import { projectsApi } from "../../src/api/endpoints/projects";
import type { Project, ProjectRole } from "../../src/types/domain";
import { ToastProvider } from "../../src/components/Toaster";

vi.mock("../../src/api/endpoints/projects", () => ({
  projectsApi: { create: vi.fn() },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const sample: Project[] = [
  { id: "p-alpha", name: "Alpha", role: "OWNER" },
  { id: "p-beta", name: "Beta", role: "EDITOR" },
  { id: "p-gamma", name: "Gamma", role: "VIEWER" },
];

const many: Project[] = Array.from({ length: 25 }, (_, index) => ({
  id: `fixture-${String(index + 1).padStart(2, "0")}`,
  name:
    index === 0
      ? "A deliberately long identifying fixture project name that must remain readable"
      : `Fixture project ${String(index + 1).padStart(2, "0")}`,
  role: (["OWNER", "EDITOR", "VIEWER"] as ProjectRole[])[index % 3],
}));

function renderPage(
  props: Partial<ComponentProps<typeof ProjectsPage>> = {},
  path = "/projects",
) {
  const choose = props.choose ?? vi.fn();
  const reload = props.reload ?? vi.fn().mockResolvedValue([]);
  render(
    <MemoryRouter initialEntries={[path]}>
      <ProjectsPage
        projects={props.projects ?? sample}
        status={props.status ?? "ready"}
        choose={choose}
        reload={reload}
        onCreated={props.onCreated}
      />
    </MemoryRouter>,
    { wrapper: ToastProvider },
  );
  return { choose, reload };
}

it("opens and closes the create dialog and restores focus", async () => {
  renderPage();
  const trigger = screen.getByRole("button", { name: "Add project" });
  await userEvent.click(trigger);
  expect(
    screen.getByRole("dialog", { name: "Create project" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Project name")).toHaveFocus();
  expect(
    screen.getByText("Member selection is not available in this version", {
      exact: false,
    }),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(
    screen.queryByRole("dialog", { name: "Create project" }),
  ).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it("prevents a second create while the first request is pending", async () => {
  let finish: ((project: Project) => void) | undefined;
  vi.mocked(projectsApi.create).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  renderPage();
  await userEvent.click(screen.getByRole("button", { name: "Add project" }));
  await userEvent.type(screen.getByLabelText("Project name"), "Northwind");
  const submit = screen.getByRole("button", { name: "Create project" });
  await userEvent.click(submit);
  expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Creating…" }));
  expect(projectsApi.create).toHaveBeenCalledTimes(1);
  expect(projectsApi.create).toHaveBeenCalledWith("Northwind");
  finish?.({ id: "p-new", name: "Northwind", role: "OWNER" });
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Creating…" }),
    ).not.toBeInTheDocument(),
  );
});

it("keeps the created project when the list refresh fails", async () => {
  vi.mocked(projectsApi.create).mockResolvedValue({
    id: "p-new",
    name: "Northwind",
    role: "OWNER",
  });
  const reload = vi.fn().mockRejectedValue(new Error("network"));
  const choose = vi.fn();
  const onCreated = vi.fn();
  renderPage({ reload, choose, onCreated });
  await userEvent.click(screen.getByRole("button", { name: "Add project" }));
  await userEvent.type(screen.getByLabelText("Project name"), "Northwind");
  await userEvent.click(screen.getByRole("button", { name: "Create project" }));
  expect(
    await screen.findByText("Project created; couldn't refresh the list."),
  ).toBeInTheDocument();
  expect(onCreated).toHaveBeenCalledWith({
    id: "p-new",
    name: "Northwind",
    role: "OWNER",
  });
  expect(choose).not.toHaveBeenCalled();
  expect(projectsApi.create).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole("button", { name: "Retry refresh" }));
  expect(reload).toHaveBeenCalledTimes(2);
  expect(projectsApi.create).toHaveBeenCalledTimes(1);
  expect(choose).not.toHaveBeenCalled();
});

it("filters the list and paginates a large fixture without inventing extra fields", async () => {
  renderPage({ projects: many });
  expect(screen.getByText("25 projects")).toBeInTheDocument();
  expect(
    screen.getByText(
      "A deliberately long identifying fixture project name that must remain readable",
    ),
  ).toBeInTheDocument();
  expect(screen.getByText("1–10 of 25 projects")).toBeInTheDocument();
  expect(screen.queryByText("Active")).not.toBeInTheDocument();
  expect(screen.queryByText(/Sources/)).not.toBeInTheDocument();
  expect(screen.getAllByRole("row")).toHaveLength(11);
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByText("11–20 of 25 projects")).toBeInTheDocument();
  expect(screen.getByText("Fixture project 11")).toBeInTheDocument();
  await userEvent.type(
    screen.getByLabelText("Filter projects"),
    "long identifying",
  );
  expect(screen.getByText("1 matching project")).toBeInTheDocument();
  expect(
    within(screen.getByRole("table")).getByText("Owner"),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Next" })).toBeDisabled();
});
