import { act, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAutoDismiss } from "../../src/hooks/useAutoDismiss";

function Message({ initial }: { initial: string }) {
  const [message, setMessage] = useState(initial);
  useAutoDismiss(message, () => setMessage(""));
  return (
    <>
      <output>{message}</output>
      <button onClick={() => setMessage("Second message")}>Replace</button>
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

it("clears the message after one minute, not before", () => {
  render(<Message initial="Project created" />);
  act(() => vi.advanceTimersByTime(59_999));
  expect(screen.getByRole("status")).toHaveTextContent("Project created");
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

it("restarts the minute when a new message replaces the old one", () => {
  render(<Message initial="First message" />);
  act(() => vi.advanceTimersByTime(40_000));
  act(() => screen.getByRole("button", { name: "Replace" }).click());
  act(() => vi.advanceTimersByTime(40_000));
  expect(screen.getByRole("status")).toHaveTextContent("Second message");
  act(() => vi.advanceTimersByTime(20_000));
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
