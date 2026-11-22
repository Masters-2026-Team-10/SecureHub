import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ApiError } from "../../src/api/client";
import { ToastProvider } from "../../src/components/Toaster";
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

const storedAnalysis = {
  status: "COMPLETED",
  model: "security-model",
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
};

function renderDetail(
  api: unknown,
  overrides: Partial<Parameters<typeof FindingDetail>[0]> = {},
) {
  return render(
    <ToastProvider>
      <FindingDetail
        projectId="project-1"
        finding={finding}
        role={editorRole}
        members={[]}
        api={api as never}
        reload={vi.fn()}
        {...overrides}
      />
    </ToastProvider>,
  );
}

it("shows a generic toast, not the backend detail, when AI is unavailable", async () => {
  const api = vi.fn((_path: string, init?: { method?: string }) =>
    init?.method === "POST"
      ? Promise.reject(
          new ApiError(
            "AI unavailable: AI is not configured (set AI_BASE_URL, AI_MODEL and AI_PROBE_TIMEOUT_SECONDS).",
            503,
          ),
        )
      : Promise.resolve([]),
  );
  renderDetail(api);
  const explain = await screen.findByRole("button", {
    name: "Explain with AI",
  });
  expect(explain).toBeEnabled();

  await userEvent.click(explain);

  const toast = await screen.findByRole("alert");
  expect(toast).toHaveTextContent("AI analysis unavailable.");
  expect(toast).not.toHaveTextContent("AI_BASE_URL");
  expect(screen.queryByText("AI advisory")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Explain with AI" })).toBeEnabled();
  await userEvent.click(
    screen.getByRole("button", { name: "Dismiss notification" }),
  );
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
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
  const view = renderDetail(api, { reload });
  await screen.findByRole("button", { name: "Explain with AI" });
  await userEvent.click(screen.getByRole("button", { name: "To fix" }));
  expect(
    screen.getByRole("button", { name: "Explain with AI" }),
  ).toBeInTheDocument();
  expect(screen.queryByText("Analyzing…")).not.toBeInTheDocument();
  finishSave({});
  await waitFor(() => expect(reload).toHaveBeenCalled());
  view.rerender(
    <ToastProvider>
      <FindingDetail
        projectId="project-1"
        finding={{ ...finding, reviewState: "TO_FIX" }}
        role={editorRole}
        members={[]}
        api={api as never}
        reload={reload}
      />
    </ToastProvider>,
  );
  expect(
    screen.getByRole("button", { name: "Explain with AI" }),
  ).toBeInTheDocument();
  const historyReads = api.mock.calls.filter(([path]) =>
    String(path).includes("/analyses?"),
  );
  expect(historyReads).toHaveLength(1);
});

it("shows a stored advisory with its model and without flashing the AI request button", async () => {
  let finishHistory: (value: unknown) => void = () => undefined;
  const api = vi.fn(
    () =>
      new Promise((resolve) => {
        finishHistory = resolve;
      }),
  );
  renderDetail(api);
  expect(screen.queryByText("Analyzing…")).toBeNull();
  expect(screen.queryByRole("button", { name: "Explain with AI" })).toBeNull();
  finishHistory([storedAnalysis]);
  expect(await screen.findByText("Stored summary")).toBeInTheDocument();
  expect(screen.getByText("Model: security-model")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Explain with AI" })).toBeNull();
  expect(screen.queryByText("Analyzing…")).toBeNull();
});

it("shows the AI advisory only after Explain with AI returns one", async () => {
  let finishAnalysis: (value: unknown) => void = () => undefined;
  const api = vi.fn((_path: string, init?: { method?: string }) =>
    init?.method === "POST"
      ? new Promise((resolve) => {
          finishAnalysis = resolve;
        })
      : Promise.resolve([]),
  );
  renderDetail(api);
  const explain = await screen.findByRole("button", {
    name: "Explain with AI",
  });
  expect(screen.queryByText("AI advisory")).not.toBeInTheDocument();

  await userEvent.click(explain);

  expect(screen.getByRole("button", { name: "Analyzing…" })).toBeDisabled();
  expect(screen.queryByText("AI advisory")).not.toBeInTheDocument();
  finishAnalysis(storedAnalysis);
  expect(await screen.findByText("AI advisory")).toBeInTheDocument();
  expect(screen.getByText("Stored summary")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Explain with AI" })).toBeNull();
});

it("reports a failed review-state save as a toast", async () => {
  const api = vi.fn((_path: string, init?: { method?: string }) =>
    init?.method === "PATCH"
      ? Promise.reject(new Error("Could not save the review state."))
      : Promise.resolve([]),
  );
  renderDetail(api);
  await screen.findByRole("button", { name: "Explain with AI" });
  await userEvent.click(screen.getByRole("button", { name: "Accepted" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Could not save the review state.",
  );
});

it("shows the same generic toast, not the backend detail, when stored analyses fail to load", async () => {
  const api = vi.fn(() =>
    Promise.reject(
      new ApiError(
        "AI unavailable: Model security-model is not available.",
        503,
      ),
    ),
  );
  renderDetail(api);

  const toast = await screen.findByRole("alert");
  expect(toast).toHaveTextContent("AI analysis unavailable.");
  expect(toast).not.toHaveTextContent("security-model");
  expect(screen.queryByText("AI advisory")).not.toBeInTheDocument();
  expect(
    await screen.findByRole("button", { name: "Explain with AI" }),
  ).toBeEnabled();
});

it("shows a Viewer the finding and stored advice without any review actions or role note", async () => {
  const api = vi.fn().mockResolvedValue([storedAnalysis]);
  renderDetail(api, { role: "VIEWER" });
  expect(await screen.findByText("Stored summary")).toBeInTheDocument();
  for (const name of [
    "Explain with AI",
    "Assign reviewer",
    "Needs review",
    "To fix",
    "Accepted",
  ]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
  expect(screen.queryByText(/Editors and Owners can/)).toBeNull();
});

it("still gives an Editor every review action the Viewer test checks for", async () => {
  renderDetail(vi.fn().mockResolvedValue([]));
  expect(
    await screen.findByRole("button", { name: "Explain with AI" }),
  ).toBeInTheDocument();
  for (const name of [
    "Assign reviewer",
    "Needs review",
    "To fix",
    "Accepted",
  ]) {
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  }
});
