import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { FindingDetail } from "../../src/features/findings/FindingDetail";
import type { Finding, ProjectRole } from "../../src/types/domain";

const editorRole: ProjectRole = "EDITOR";

const finding: Finding = {
  id: "finding-1",
  scanId: "scan-1",
  title: "Reflected XSS",
  ruleId: "CWE-79",
  location: "a.js",
  assignee: null,
  reviewState: "NEEDS_REVIEW",
  severity: "HIGH",
  scanner: "semgrep",
  evidence: {},
};

function renderDetail(aiStatus: { available: boolean; reason: string }) {
  const api = vi.fn().mockResolvedValue([]);
  render(
    <FindingDetail
      projectId="project-1"
      finding={finding}
      role={editorRole}
      members={[]}
      aiStatus={aiStatus}
      api={api}
      reload={vi.fn()}
    />,
  );
  return api;
}

it("disables AI actions and says why when Ollama is unavailable", async () => {
  const api = renderDetail({
    available: false,
    reason: "Ollama could not be reached.",
  });
  const explain = await screen.findByRole("button", {
    name: "Explain with AI",
  });
  expect(explain).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent(
    "AI unavailable. Ollama could not be reached.",
  );
  expect(api).not.toHaveBeenCalledWith(
    expect.stringContaining("/analysis"),
    expect.anything(),
  );
});

it("keeps AI actions enabled when Ollama is available", async () => {
  renderDetail({ available: true, reason: "" });
  expect(
    await screen.findByRole("button", { name: "Explain with AI" }),
  ).toBeEnabled();
  expect(screen.queryByText(/AI unavailable/)).not.toBeInTheDocument();
});

it("does not show AI loading or refetch AI history when the review state changes", async () => {
  let finishSave: (value: unknown) => void = () => undefined;
  const api = vi.fn((_path: string, init?: { method?: string }) =>
    init?.method === "PATCH"
      ? new Promise((resolve) => {
          finishSave = resolve;
        })
      : Promise.resolve([]),
  );
  const reload = vi.fn().mockResolvedValue(undefined);
  const view = render(
    <FindingDetail
      projectId="project-1"
      finding={finding}
      role={editorRole}
      members={[]}
      aiStatus={{ available: true, reason: "" }}
      api={api as never}
      reload={reload}
    />,
  );
  await screen.findByRole("button", { name: "Explain with AI" });
  await userEvent.click(screen.getByRole("button", { name: "To fix" }));
  expect(
    screen.getByRole("button", { name: "Explain with AI" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("Loading AI recommendation…"),
  ).not.toBeInTheDocument();
  finishSave({});
  await waitFor(() => expect(reload).toHaveBeenCalled());
  view.rerender(
    <FindingDetail
      projectId="project-1"
      finding={{ ...finding, reviewState: "TO_FIX" }}
      role={editorRole}
      members={[]}
      aiStatus={{ available: true, reason: "" }}
      api={api as never}
      reload={reload}
    />,
  );
  expect(
    screen.getByRole("button", { name: "Explain with AI" }),
  ).toBeInTheDocument();
  const historyReads = api.mock.calls.filter(([path]) =>
    String(path).includes("/analyses?"),
  );
  expect(historyReads).toHaveLength(1);
});

it("shows a stored advisory without flashing the AI request button", async () => {
  let finishHistory: (value: unknown) => void = () => undefined;
  const api = vi.fn(
    () =>
      new Promise((resolve) => {
        finishHistory = resolve;
      }),
  );
  render(
    <FindingDetail
      projectId="project-1"
      finding={finding}
      role={editorRole}
      members={[]}
      aiStatus={{ available: true, reason: "" }}
      api={api as never}
      reload={vi.fn()}
    />,
  );
  expect(screen.queryByText("Loading AI recommendation…")).toBeNull();
  expect(screen.queryByRole("button", { name: "Explain with AI" })).toBeNull();
  finishHistory([
    {
      status: "COMPLETED",
      provider: "ollama",
      model: "qwen2.5-coder:7b",
      createdAt: "2026-10-24T00:00:00Z",
      result: {
        summary: "Stored summary",
        falsePositiveAssessment: "uncertain",
        confidence: 0.5,
        risk: "medium",
        rationale: "Because",
        remediation: [],
        verification: [],
        citations: [],
        limitations: [],
      },
    },
  ]);
  expect(await screen.findByText("Stored summary")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Explain with AI" })).toBeNull();
  expect(screen.queryByText("Loading AI recommendation…")).toBeNull();
});
