import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { ScanHistory } from "../../src/features/scans/ScanHistory";
import type { Scan } from "../../src/types/domain";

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
  await userEvent.click(
    screen.getByRole("button", { name: /View results \(2\)/ }),
  );
  expect(onView).toHaveBeenCalledWith(scan);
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
    screen.getByRole("button", { name: "Inspect scan https://example.test" }),
  );
  expect(
    screen.getByRole("dialog", { name: "Scan scan-failed" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Target did not respond")).toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Inspect scan https://example.test" }),
  ).toHaveFocus();
});
