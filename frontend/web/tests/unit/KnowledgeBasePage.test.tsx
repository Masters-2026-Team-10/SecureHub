import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { KnowledgeBase } from "../../src/features/intelligence/KnowledgeBasePage";
import { projectsApi } from "../../src/api/endpoints/projects";
import type { ProjectRole } from "../../src/types/domain";
import { ToastProvider } from "../../src/components/Toaster";

const editorRole: ProjectRole = "EDITOR";
const viewerRole: ProjectRole = "VIEWER";

vi.mock("../../src/api/endpoints/projects", () => ({
  projectsApi: {
    addDocument: vi.fn(),
    removeDocument: vi.fn(),
    addGlobalDocument: vi.fn(),
    removeGlobalDocument: vi.fn(),
  },
}));

it("submits a project security reference without calling it verified", async () => {
  vi.mocked(projectsApi.addDocument).mockResolvedValue({
    id: "doc-1",
    title: "OWASP",
    url: "https://owasp.org/www-community/attacks/SQL_Injection",
    fetchedAt: "2026-10-11T00:00:00Z",
  });
  const reload = vi.fn().mockResolvedValue(undefined);
  render(
    <KnowledgeBase
      projectId="p1"
      role={editorRole}
      documents={[]}
      globalDocuments={{ canManage: false, documents: [] }}
      reload={reload}
    />,
    { wrapper: ToastProvider },
  );
  expect(
    screen.queryByText(/Verified external reference/i),
  ).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Add reference" }));
  await userEvent.type(screen.getByLabelText("Reference title"), "OWASP");
  await userEvent.type(
    screen.getByLabelText("Reference URL"),
    "https://owasp.org/www-community/attacks/SQL_Injection",
  );
  await userEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Add reference",
    }),
  );
  expect(projectsApi.addDocument).toHaveBeenCalledWith("p1", {
    title: "OWASP",
    url: "https://owasp.org/www-community/attacks/SQL_Injection",
  });
  expect(
    await screen.findByText(/Security reference added/),
  ).toBeInTheDocument();
  expect(reload).toHaveBeenCalled();
});

it("hides global write when the server did not grant management", () => {
  render(
    <KnowledgeBase
      projectId="p1"
      role={viewerRole}
      documents={[
        {
          id: "doc-1",
          title: "Internal note",
          url: "https://example.org/note",
          fetchedAt: "2026-10-11T00:00:00Z",
        },
      ]}
      globalDocuments={{ canManage: false, documents: [] }}
      reload={vi.fn()}
    />,
  );
  expect(screen.queryByLabelText("Reference title")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Remove" }),
  ).not.toBeInTheDocument();
});
