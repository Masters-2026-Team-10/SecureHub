import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Search, type SearchResult } from "../../src/layout/Search";
import type { Project } from "../../src/types/domain";

const results: SearchResult[] = [
  { item: { id: "p1" } as Project, type: "Project", label: "Payments API" },
  { item: { id: "p2" } as Project, type: "Project", label: "Payroll portal" },
];

it("selects the keyboard-highlighted result with Enter", async () => {
  const onSelect = vi.fn();
  render(
    <Search
      value="pay"
      results={results}
      open
      onChange={vi.fn()}
      onOpen={vi.fn()}
      onClose={vi.fn()}
      onSelect={onSelect}
    />,
  );
  const input = screen.getByRole("combobox", { name: "Search SecureHub" });
  expect(input).toHaveAttribute("aria-expanded", "true");
  await userEvent.click(input);
  await userEvent.keyboard("{ArrowDown}");
  expect(
    screen.getByRole("option", { name: /Payroll portal/ }),
  ).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("{Enter}");
  expect(onSelect).toHaveBeenCalledWith(results[1]);
});
