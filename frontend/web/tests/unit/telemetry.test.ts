import { afterEach, describe, expect, it, vi } from "vitest";
import type { Span } from "@opentelemetry/sdk-trace";
import {
  sampleRate,
  scheduleTelemetry,
  telemetryEnabled,
} from "../../src/observability/scheduleTelemetry";
import { redactUrls, safeUrl } from "../../src/observability/telemetry";

const env = (values: Partial<ImportMetaEnv>) => values as ImportMetaEnv;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("scheduleTelemetry", () => {
  it("never loads the tracing chunk when it is not enabled", () => {
    vi.useFakeTimers();
    const load = vi.fn();
    scheduleTelemetry(load, env({}));
    scheduleTelemetry(load, env({ VITE_OTEL_ENABLED: "1" }));
    vi.runAllTimers();
    expect(load).not.toHaveBeenCalled();
    expect(telemetryEnabled(env({}))).toBe(false);
  });

  it("loads tracing only after the page is idle, with the configured rate", async () => {
    vi.useFakeTimers();
    const startTelemetry = vi.fn();
    const load = vi.fn().mockResolvedValue({ startTelemetry });
    scheduleTelemetry(
      load,
      env({ VITE_OTEL_ENABLED: "true", VITE_OTEL_SAMPLE_RATE: "0.25" }),
    );
    expect(load).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(load).toHaveBeenCalledOnce();
    expect(startTelemetry).toHaveBeenCalledWith(0.25);
  });

  it("ignores a failed chunk load so the app keeps working", async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockRejectedValue(new Error("chunk missing"));
    scheduleTelemetry(load, env({ VITE_OTEL_ENABLED: "true" }));
    await expect(vi.runAllTimersAsync()).resolves.not.toThrow();
  });

  it("clamps the sample rate to 0..1 and defaults to 1", () => {
    expect(sampleRate(env({}))).toBe(1);
    expect(sampleRate(env({ VITE_OTEL_SAMPLE_RATE: "7" }))).toBe(1);
    expect(sampleRate(env({ VITE_OTEL_SAMPLE_RATE: "-1" }))).toBe(0);
    expect(sampleRate(env({ VITE_OTEL_SAMPLE_RATE: "nope" }))).toBe(1);
  });
});

describe("URL redaction", () => {
  it("keeps origin and path only", () => {
    expect(
      safeUrl(
        "/api/v1/auth/callback?code=one-time#frag",
        "https://app.example",
      ),
    ).toBe("https://app.example/api/v1/auth/callback");
  });

  it("scrubs span URL attributes before export", () => {
    const attributes: Record<string, unknown> = {
      "http.url": "https://app.example/login?token=secret",
      "url.path": "/login?token=secret",
      "http.method": "GET",
    };
    const span = {
      attributes,
      setAttribute: (key: string, value: unknown) => {
        attributes[key] = value;
      },
    } as unknown as Span;
    redactUrls.onEnding?.(span);
    expect(attributes).toEqual({
      "http.url": "https://app.example/login",
      "url.path": "/login",
      "http.method": "GET",
    });
  });
});
