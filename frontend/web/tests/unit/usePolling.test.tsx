import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePolling } from "../../src/hooks/usePolling";

afterEach(() => vi.useRealTimers());

it("does not overlap refreshes and aborts work on unmount", async () => {
  vi.useFakeTimers();
  let finishFirst!: () => void;
  const first = new Promise<void>((resolve) => {
    finishFirst = resolve;
  });
  const signals: AbortSignal[] = [];
  const task = vi.fn((signal: AbortSignal) => {
    signals.push(signal);
    return signals.length === 1 ? first : Promise.resolve();
  });
  const hook = renderHook(() => usePolling(task, 1000, true, "project-one"));
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(task).toHaveBeenCalledTimes(1);
  await act(async () => {
    finishFirst();
    await first;
  });
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(task).toHaveBeenCalledTimes(2);
  hook.unmount();
  expect(signals.every((signal) => signal.aborted)).toBe(true);
});
