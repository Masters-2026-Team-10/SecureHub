import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { ScanHistory } from "../../src/features/scans/ScanHistory";
import type { Scan } from "../../src/types/domain";

it("resolves a SAST repository id from already loaded project data", () => {
  const scan: Scan = {
    id: "scan-42",
    targetType: "SAST",
    target: "repo-1",
    status: "SUCCEEDED",
    createdAt: "2026-10-02T00:00:00Z",
    findingCount: 2,
  };
  render(
    <MemoryRouter>
      <ScanHistory
        scans={[scan]}
        repositories={[
          {
            id: "repo-1",
            name: "Example repo",
            cloneUrl: "https://github.com/org/example.git",
            defaultBranch: "main",
          },
        ]}
        onView={vi.fn()}
      />
    </MemoryRouter>,
  );
  expect(screen.getByText("Example repo")).toBeInTheDocument();
  expect(screen.getByText("repo-1")).toBeInTheDocument();
  expect(
    screen.getByText(/The server returns at most the latest 100 scans/),
  ).toBeInTheDocument();
});

it("opens the selected completed scan's results", async () => {
  const scan: Scan = {
    id: "scan-42",
    targetType: "SAST",
    target: "repo/example",
    status: "SUCCEEDED",
    createdAt: "2026-10-02T00:00:00Z",
    findingCount: 2,
  };
  const onView = vi.fn();
  render(
    <MemoryRouter>
      <ScanHistory scans={[scan]} onView={onView} />
    </MemoryRouter>,
  );
  expect(screen.getByText("2")).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: /View results \(2\)/ }),
  );
  expect(onView).toHaveBeenCalledWith(scan);
});

it("hides the findings button until a completed scan has results", () => {
  const scans: Scan[] = [
    {
      id: "scan-zero",
      targetType: "SAST",
      target: "repo/clean",
      status: "SUCCEEDED",
      createdAt: "2026-10-02T00:00:00Z",
      findingCount: 0,
    },
    {
      id: "scan-failed",
      targetType: "DAST",
      target: "https://example.test",
      status: "FAILED",
      createdAt: "2026-10-02T01:00:00Z",
      findingCount: 3,
    },
    {
      id: "scan-running",
      targetType: "SAST",
      target: "repo/running",
      status: "RUNNING",
      createdAt: "2026-10-02T02:00:00Z",
      findingCount: 0,
    },
  ];
  render(
    <MemoryRouter>
      <ScanHistory scans={scans} onView={vi.fn()} />
    </MemoryRouter>,
  );
  expect(screen.getAllByText("0")).toHaveLength(2);
  expect(screen.getByText("3")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /View results/ }),
  ).not.toBeInTheDocument();
});

it("shows failed scan diagnostics in a keyboard-closeable detail sheet", async () => {
  const scan: Scan = {
    id: "scan-failed",
    targetType: "DAST",
    target: "https://example.test",
    status: "FAILED",
    createdAt: "2026-10-02T00:00:00Z",
    findingCount: 0,
    failureReason: "Target did not respond",
  };
  render(
    <MemoryRouter>
      <ScanHistory scans={[scan]} onView={vi.fn()} />
    </MemoryRouter>,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "https://example.test, inspect scan" }),
  );
  expect(
    screen.getByRole("dialog", { name: "Scan scan-failed" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Target did not respond")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Open scan results|View results/ }),
  ).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "https://example.test, inspect scan" }),
  ).toHaveFocus();
});

it("labels durable-orchestration statuses and explains a retry in the detail sheet", async () => {
  const scans: Scan[] = [
    {
      id: "scan-retry",
      targetType: "SAST",
      target: "repo/retry",
      status: "RETRY_WAIT",
      createdAt: "2026-10-02T00:00:00Z",
      findingCount: 0,
    },
    {
      id: "scan-processing",
      targetType: "SAST",
      target: "repo/processing",
      status: "PROCESSING_RESULTS",
      createdAt: "2026-10-02T01:00:00Z",
      findingCount: 0,
    },
    {
      id: "scan-cancelled",
      targetType: "DAST",
      target: "https://example.test",
      status: "CANCELLED",
      createdAt: "2026-10-02T02:00:00Z",
      findingCount: 0,
    },
  ];
  render(
    <MemoryRouter>
      <ScanHistory scans={scans} onView={vi.fn()} />
    </MemoryRouter>,
  );
  expect(screen.getAllByText("Retrying").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Processing results").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Cancelled").length).toBeGreaterThan(0);
  await userEvent.click(
    screen.getByRole("button", { name: "repo/retry, inspect scan" }),
  );
  expect(screen.getByRole("status")).toHaveTextContent("A retry is scheduled");
});
