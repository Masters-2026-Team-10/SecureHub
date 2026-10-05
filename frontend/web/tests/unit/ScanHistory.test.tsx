import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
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
  render(<ScanHistory scans={[scan]} onView={onView} />);
  await userEvent.click(
    screen.getByRole("button", { name: /View results \(2\)/ }),
  );
  expect(onView).toHaveBeenCalledWith(scan);
});
