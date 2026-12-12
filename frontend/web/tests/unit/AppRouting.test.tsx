import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import App from "../../src/App";
import { useScans } from "../../src/features/scans/useScans";
import type { Scan } from "../../src/types/domain";

const session = vi.hoisted(() => ({ user: "" }));
vi.mock("../../src/auth/useAuth", () => ({
  useAuth: () => ({
    email: session.user,
    displayName: "",
    ready: true,
    acceptLogin: vi.fn(),
    signOut: vi.fn(),
  }),
}));
vi.mock("../../src/auth/LoginPage", () => ({
  LoginPage: () => <div>SecureHub login</div>,
}));
vi.mock("../../src/hooks/usePolling", () => ({ usePolling: vi.fn() }));
vi.mock("../../src/features/scans/useScans", () => ({ useScans: vi.fn() }));
const accessibleProject = {
  id: "project-1",
  name: "Alpha",
  role: "OWNER" as const,
};
const catalog = vi.hoisted(() => ({
  projects: [
    {
      id: "project-1",
      name: "Alpha",
      role: "OWNER" as const,
    },
  ],
}));

vi.mock("../../src/api/endpoints/projects", () => ({
  projectsApi: {
    list: () => Promise.resolve(catalog.projects),
    create: vi.fn(),
    members: () => Promise.resolve({ members: [], invitations: [] }),
  },
}));
vi.mock("../../src/api/endpoints/scans", () => ({
  scansApi: { list: () => Promise.resolve([]) },
}));
vi.mock("../../src/api/endpoints/findings", () => ({
  findingsApi: { list: () => Promise.resolve([]) },
}));
vi.mock("../../src/api/endpoints/notifications", () => ({
  notificationsApi: {
    list: () => Promise.resolve({ preferences: {}, notifications: [] }),
  },
}));
const apiCalls = vi.hoisted(() => ({ paths: [] as string[] }));
vi.mock("../../src/api/client", () => ({
  apiRequest: (path: string) => {
    apiCalls.paths.push(path);
    return Promise.resolve([]);
  },
}));

function LocationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">
        {location.pathname + location.search}
      </output>
      <output data-testid="return-path">
        {(location.state as { from?: string } | null)?.from || ""}
      </output>
      <button onClick={() => navigate(-1)}>Back</button>
      <button onClick={() => navigate(1)}>Forward</button>
    </>
  );
}

beforeEach(() => {
  session.user = "";
  localStorage.clear();
  apiCalls.paths = [];
  catalog.projects = [accessibleProject];
});

it("advances the active scan timer without another scan response", async () => {
  session.user = "owner@example.test";
  const { unmount } = render(
    <MemoryRouter initialEntries={["/projects/project-1/scans"]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: "Scan history" });

  const updateScans = vi.mocked(useScans).mock.lastCall![3];
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-13T10:00:05Z"));
    const scan: Scan = {
      id: "scan-1",
      targetType: "SAST",
      target: "example-repo",
      status: "RUNNING",
      createdAt: "2026-12-13T10:00:00Z",
      findingCount: 0,
    };
    act(() => updateScans([scan]));
    expect(screen.getByText("· 5s")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByText("· 8s")).toBeInTheDocument();

    act(() => updateScans([{ ...scan, status: "SUCCEEDED" }]));
    expect(screen.queryByTitle("Time since the scan was requested")).toBeNull();
  } finally {
    unmount();
    vi.useRealTimers();
  }
});

it("renders a direct /login load without redirecting or loading project data", async () => {
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  expect(await screen.findByText("SecureHub login")).toBeInTheDocument();
  expect(screen.getByTestId("location")).toHaveTextContent("/login");
  expect(apiCalls.paths).toEqual([]);
});

it("redirects a protected direct link to login and retains its return address", async () => {
  render(
    <MemoryRouter initialEntries={["/projects/project-1/findings?scan=scan-1"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  expect(await screen.findByText("SecureHub login")).toBeInTheDocument();
  expect(screen.getByTestId("location")).toHaveTextContent("/login");
  expect(screen.getByTestId("return-path")).toHaveTextContent(
    "/projects/project-1/findings?scan=scan-1",
  );
});

it("shows a not-found view for an unknown signed-in route", async () => {
  session.user = "owner@example.test";
  render(
    <MemoryRouter initialEntries={["/does-not-exist"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Page not found")).toBeInTheDocument();
  expect(screen.getByTestId("location")).toHaveTextContent("/does-not-exist");
});

it("follows sidebar navigation and browser back and forward history", async () => {
  session.user = "owner@example.test";
  localStorage.setItem("project", "project-1");
  render(
    <MemoryRouter initialEntries={["/projects/project-1/overview"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await screen.findByRole("button", { name: "Overview" });
  // Pages load lazily and router navigations are transitions, so the location
  // updates once the next page's chunk is ready: wait for it rather than assert at once.
  const location = () => screen.getByTestId("location");
  await userEvent.click(screen.getByRole("button", { name: "Projects" }));
  await waitFor(() => expect(location()).toHaveTextContent(/^\/projects$/));
  await userEvent.click(screen.getByRole("button", { name: "Back" }));
  await waitFor(() =>
    expect(location()).toHaveTextContent(/^\/projects\/project-1\/overview$/),
  );
  await userEvent.click(screen.getByRole("button", { name: "Forward" }));
  await waitFor(() => expect(location()).toHaveTextContent(/^\/projects$/));
});

it("redirects legacy Sources and workspace duplicates to canonical pages", async () => {
  session.user = "owner@example.test";
  render(
    <MemoryRouter initialEntries={["/projects/project-1/sources?scan=scan-1"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  expect(await screen.findByTestId("location")).toHaveTextContent(
    "/projects/project-1/scans?scan=scan-1",
  );
});

it("sends document-intent Sources bookmarks to Scans", async () => {
  session.user = "owner@example.test";
  render(
    <MemoryRouter
      initialEntries={["/projects/project-1/sources?intent=documents"]}
    >
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  expect(await screen.findByTestId("location")).toHaveTextContent(
    "/projects/project-1/scans?intent=documents",
  );
});

it("opens the first project when Overview, Scans, or Findings are clicked without a selection", async () => {
  session.user = "owner@example.test";
  render(
    <MemoryRouter initialEntries={["/projects"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await screen.findByRole("button", { name: "Overview" });
  await screen.findAllByText("Alpha");
  // Scope to the sidebar: page content (e.g. the scan table's "Findings" column) reuses names.
  const nav = () => within(screen.getByLabelText("Workspace navigation"));
  await userEvent.click(nav().getByRole("button", { name: "Overview" }));
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/projects/project-1/overview",
    ),
  );
  await userEvent.click(nav().getByRole("button", { name: "Scans" }));
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/projects/project-1/scans",
    ),
  );
  await userEvent.click(nav().getByRole("button", { name: "Findings" }));
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/projects/project-1/findings",
    ),
  );
});

it("selects the first project from home when none is stored", async () => {
  session.user = "owner@example.test";
  render(
    <MemoryRouter initialEntries={["/"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/projects/project-1/overview",
    ),
  );
});

it("routes the former home path to the selected project Overview", async () => {
  session.user = "owner@example.test";
  localStorage.setItem("project", "project-1");
  render(
    <MemoryRouter initialEntries={["/"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/projects/project-1/overview",
    ),
  );
});

it("shows no projects assigned when the account has none", async () => {
  session.user = "owner@example.test";
  catalog.projects = [];
  render(
    <MemoryRouter initialEntries={["/"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/projects?notice=no-projects",
    ),
  );
  expect(screen.getAllByText(/No projects assigned/).length).toBeGreaterThan(0);
});

it("never requests a project this account cannot open", async () => {
  session.user = "new@example.test";
  // Left behind by an earlier account; the list below does not include it.
  localStorage.setItem("project", "stale-project");
  render(
    <MemoryRouter initialEntries={["/"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/projects/project-1/overview",
    ),
  );
  await waitFor(() => expect(apiCalls.paths.length).toBeGreaterThan(0));
  expect(
    apiCalls.paths.filter((path) => path.includes("stale-project")),
  ).toEqual([]);
  expect(localStorage.getItem("project")).toBe("project-1");
});

it("clears a stale project selection when the account has no projects", async () => {
  session.user = "new@example.test";
  catalog.projects = [];
  localStorage.setItem("project", "stale-project");
  render(
    <MemoryRouter initialEntries={["/"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/projects?notice=no-projects",
    ),
  );
  expect(apiCalls.paths).toEqual([]);
  expect(localStorage.getItem("project")).toBeNull();
});
