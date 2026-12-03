import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  TOAST_LIFETIME_MS,
  ToastProvider,
  useToast,
  type ToastKind,
} from "../../src/components/Toaster";

function Trigger({ message, kind }: { message: string; kind?: ToastKind }) {
  const notify = useToast();
  return (
    <button type="button" onClick={() => notify(message, kind)}>
      Notify
    </button>
  );
}

function renderTrigger(message: string, kind?: ToastKind) {
  return render(
    <ToastProvider>
      <Trigger message={message} kind={kind} />
    </ToastProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

it("shows a toast and dismisses it after one minute", () => {
  vi.useFakeTimers();
  renderTrigger("Project created.", "success");
  fireEvent.click(screen.getByRole("button", { name: "Notify" }));
  expect(screen.getByRole("status")).toHaveTextContent("Project created.");

  act(() => {
    vi.advanceTimersByTime(TOAST_LIFETIME_MS - 1);
  });
  expect(screen.getByRole("status")).toBeInTheDocument();

  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("announces errors as alerts and closes them from the dismiss button", () => {
  renderTrigger("Could not save.", "danger");
  fireEvent.click(screen.getByRole("button", { name: "Notify" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Could not save.");

  fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("keeps at most three toasts visible", () => {
  renderTrigger("Saved.");
  const button = screen.getByRole("button", { name: "Notify" });
  for (let i = 0; i < 5; i += 1) fireEvent.click(button);
  expect(screen.getAllByRole("status")).toHaveLength(3);
});

it("groups toasts in a named Notifications region", () => {
  renderTrigger("Saved.");
  const region = screen.getByRole("region", { name: "Notifications" });
  fireEvent.click(screen.getByRole("button", { name: "Notify" }));
  expect(region).toContainElement(screen.getByRole("status"));
});
