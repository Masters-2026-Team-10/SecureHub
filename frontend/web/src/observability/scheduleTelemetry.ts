// Browser tracing is optional and never on the critical path: the SDK is a
// separate lazy chunk requested only after the page has loaded and gone idle.
export function telemetryEnabled(
  env: ImportMetaEnv = import.meta.env,
): boolean {
  return env.VITE_OTEL_ENABLED === "true";
}

export function sampleRate(env: ImportMetaEnv = import.meta.env): number {
  const rate = Number(env.VITE_OTEL_SAMPLE_RATE ?? "1");
  return Number.isFinite(rate) ? Math.min(1, Math.max(0, rate)) : 1;
}

export function scheduleTelemetry(
  load: () => Promise<{ startTelemetry: (rate: number) => void }> = () =>
    import("./telemetry"),
  env: ImportMetaEnv = import.meta.env,
): void {
  if (!telemetryEnabled(env)) return;
  const start = () => {
    // Telemetry must never break the app; a failed chunk load is ignored.
    load()
      .then((module) => module.startTelemetry(sampleRate(env)))
      .catch(() => undefined);
  };
  const whenIdle = () =>
    typeof window.requestIdleCallback === "function"
      ? window.requestIdleCallback(start, { timeout: 5000 })
      : window.setTimeout(start, 2000);
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}
