import { useEffect, useRef } from "react";

export function usePolling(
  task: (signal: AbortSignal) => Promise<unknown>,
  intervalMs: number,
  enabled = true,
) {
  const latestTask = useRef(task);
  latestTask.current = task;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: number | undefined;

    const schedule = async () => {
      if (controller.signal.aborted) return;
      if (document.visibilityState === "visible") {
        await latestTask.current(controller.signal).catch(() => undefined);
      }
      if (!controller.signal.aborted) timer = window.setTimeout(schedule, intervalMs);
    };
    const refreshVisible = () => {
      if (document.visibilityState === "visible") void schedule();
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
  }, [enabled, intervalMs]);
}
