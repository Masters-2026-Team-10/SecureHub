import { useEffect, useRef } from "react";

/** How long an action-result message stays on screen. */
export const MESSAGE_LIFETIME_MS = 60_000;

/**
 * Clears an action-result message after `ms`. A new message restarts the timer.
 * `clear` may change on every render; only the latest one is called.
 */
export function useAutoDismiss(
  message: string,
  clear: () => void,
  ms: number = MESSAGE_LIFETIME_MS,
) {
  const latestClear = useRef(clear);
  latestClear.current = clear;
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => latestClear.current(), ms);
    return () => window.clearTimeout(timer);
  }, [message, ms]);
}
