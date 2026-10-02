import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import App from "../../src/App";

const session = vi.hoisted(() => ({ user: "" }));
vi.mock("../../src/auth/useAuth", () => ({
  useAuth: () => ({
    email: session.user,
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
vi.mock("../../src/api/endpoints/projects", () => ({
  projectsApi: { list: () => Promise.resolve([]) },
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
vi.mock("../../src/api/client", () => ({
  apiRequest: () => Promise.resolve([]),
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
  render(
    <MemoryRouter initialEntries={["/"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: /Projects/ }));
  expect(screen.getByTestId("location")).toHaveTextContent("/projects");
  await userEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByTestId("location")).toHaveTextContent(/^\/$/);
  await userEvent.click(screen.getByRole("button", { name: "Forward" }));
  expect(screen.getByTestId("location")).toHaveTextContent("/projects");
});
