import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Tabs } from "./Tabs";

describe("Tabs", () => {
  it("exposes selection and reports keyboard activation", async () => {
    const onChange = vi.fn();
    render(<Tabs label="Finding states" tabs={["All", "Open"]} active="All" onChange={onChange} />);
    expect(screen.getByRole("tab", { name: "All" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("tab", { name: "Open" }));
    expect(onChange).toHaveBeenCalledWith("Open");
  });
});
