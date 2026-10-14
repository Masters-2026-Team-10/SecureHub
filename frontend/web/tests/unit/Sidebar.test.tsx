import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Sidebar } from "../../src/layout/Sidebar";

it("closes mobile navigation with Escape and restores focus", async () => {
  const navigate = vi.fn();
  function Example() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button className="mobile-menu" onClick={() => setOpen(true)}>
          Open navigation
        </button>
        <Sidebar
          page="Scans"
          collapsed={false}
          mobileOpen={open}
          onMobileClose={() => setOpen(false)}
          onToggle={vi.fn()}
          onNavigate={navigate}
        />
      </>
    );
  }
  render(<Example />);
  await userEvent.click(
    screen.getByRole("button", { name: "Open navigation" }),
  );
  expect(
    screen.getByRole("button", { name: "Close navigation" }),
  ).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  expect(screen.getByRole("button", { name: "Open navigation" })).toHaveFocus();
  expect(screen.getByRole("button", { name: "Scans" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(
    screen.queryByRole("button", { name: "Sources" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
});
