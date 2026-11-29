import { render, screen, within } from "@testing-library/react";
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
  expect(screen.queryByText("repo-1")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Example repo, inspect scan" }),
  ).toHaveAttribute("title", "https://github.com/org/example.git");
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
  const failedScanLink = screen.getByRole("button", {
    name: "https://example.test, inspect scan",
  });
  expect(
    within(failedScanLink.closest("tr")!).getByText("3"),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /View results/ }),
  ).not.toBeInTheDocument();
});

it("filters every server-reported active scan state as active", async () => {
  const statuses = [
    "QUEUED",
    "RUNNING",
    "RETRY_WAIT",
    "PROCESSING_RESULTS",
    "CANCELLATION_REQUESTED",
    "SUCCEEDED",
    "CANCELLED",
    "FAILED",
    "INCOMPLETE",
  ] as const;
  const scans: Scan[] = statuses.map((status) => ({
    id: `scan-${status}`,
    targetType: "SAST",
    target: `repo/${status.toLowerCase()}`,
    status,
    createdAt: "2026-10-02T00:00:00Z",
    findingCount: 0,
  }));

  render(
    <MemoryRouter>
      <ScanHistory scans={scans} onView={vi.fn()} />
    </MemoryRouter>,
  );

  const filters = screen.getByRole("group", {
    name: "Filter scans by status",
  });
  await userEvent.click(screen.getByRole("button", { name: /Active/ }));

  expect(screen.getByText("5 of 9 loaded")).toBeInTheDocument();
  expect(
    screen.getByRole("button", {
      name: "repo/retry_wait, inspect scan",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", {
      name: "repo/processing_results, inspect scan",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", {
      name: "repo/cancellation_requested, inspect scan",
    }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "repo/cancelled, inspect scan" }),
  ).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: /Completed/ }));
  expect(screen.getByText("2 of 9 loaded")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "repo/cancelled, inspect scan" }),
  ).toBeInTheDocument();
  expect(filters).toBeInTheDocument();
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

it("shows coverage warnings without demoting a completed scan", async () => {
  const scan: Scan = {
    id: "scan-warn",
    targetType: "SAST",
    target: "repo/example",
    status: "SUCCEEDED",
    createdAt: "2026-10-02T00:00:00Z",
    findingCount: 50,
    scannerWarnings: { count: 34, syntax: 31, timeouts: 3, other: 0 },
  };
  const onView = vi.fn();
  render(
    <MemoryRouter>
      <ScanHistory scans={[scan]} onView={onView} />
    </MemoryRouter>,
  );
  const scanLink = screen.getByRole("button", {
    name: "repo/example, inspect scan",
  });
  expect(
    within(scanLink.closest("tr")!).getByText("Completed"),
  ).toBeInTheDocument();
  await userEvent.click(scanLink);
  expect(
    screen.getByText(/34 scanner warnings: 31 files could not be fully parsed/),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Findings may not cover those files/),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: /Open scan results/ }),
  );
  expect(onView).toHaveBeenCalledWith(scan);
});

it("opens results for an incomplete scan and explains its coverage gap", async () => {
  const scan: Scan = {
    id: "scan-partial",
    targetType: "SAST",
    target: "repo/partial",
    status: "INCOMPLETE",
    createdAt: "2026-10-02T00:00:00Z",
    findingCount: 4,
    failureReason: "Scanner reported errors; some files were not analyzed.",
  };
  const onView = vi.fn();
  render(
    <MemoryRouter>
      <ScanHistory scans={[scan]} onView={onView} />
    </MemoryRouter>,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "repo/partial, inspect scan" }),
  );
  expect(screen.getByText("Coverage warning")).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: /Open scan results/ }),
  );
  expect(onView).toHaveBeenCalledWith(scan);
});

const runningScan: Scan = {
  id: "scan-7",
  targetType: "SAST",
  target: "repo/example",
  status: "RUNNING",
  createdAt: "2026-10-02T00:00:00Z",
  findingCount: 0,
};

function renderDetail(scan: Scan, onCancel?: (scan: Scan) => Promise<void>) {
  return render(
    <MemoryRouter initialEntries={[`/?scanDetail=${scan.id}`]}>
      <ScanHistory scans={[scan]} onCancel={onCancel} />
    </MemoryRouter>,
  );
}

it("cancels an active scan from its detail when the role allows it", async () => {
  const onCancel = vi.fn().mockResolvedValue(undefined);
  renderDetail(runningScan, onCancel);
  await userEvent.click(screen.getByRole("button", { name: "Cancel scan" }));
  expect(onCancel).toHaveBeenCalledWith(runningScan);
});

it("offers no cancel without permission or once a scan has finished", () => {
  const { unmount } = renderDetail(runningScan);
  expect(
    screen.queryByRole("button", { name: "Cancel scan" }),
  ).not.toBeInTheDocument();
  unmount();
  renderDetail({ ...runningScan, status: "SUCCEEDED" }, vi.fn());
  expect(
    screen.queryByRole("button", { name: "Cancel scan" }),
  ).not.toBeInTheDocument();
});
