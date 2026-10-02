import { useEffect, useRef } from "react";

export function usePolling(
  task: (signal: AbortSignal) => Promise<unknown>,
  intervalMs: number,
  enabled = true,
  scope?: string,
) {
  const latestTask = useRef(task);
  latestTask.current = task;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let running = false;

    const schedule = async () => {
      if (
        controller.signal.aborted ||
        running ||
        document.visibilityState !== "visible"
      )
        return;
      running = true;
      try {
        await latestTask.current(controller.signal);
      } catch {
        // The caller owns error reporting; keep the next refresh available.
      } finally {
        running = false;
      }
      if (!controller.signal.aborted)
        timer = window.setTimeout(schedule, intervalMs);
    };
    const refreshVisible = () => {
      if (document.visibilityState === "visible" && !running) {
        if (timer !== undefined) window.clearTimeout(timer);
        void schedule();
      }
    };

    timer = window.setTimeout(schedule, intervalMs);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [enabled, intervalMs, scope]);
}
