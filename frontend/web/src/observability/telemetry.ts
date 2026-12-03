import { context, propagation, trace } from "@opentelemetry/api";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { registerInstrumentations } from "@opentelemetry/instrumentation";
import { DocumentLoadInstrumentation } from "@opentelemetry/instrumentation-document-load";
import { FetchInstrumentation } from "@opentelemetry/instrumentation-fetch";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  BatchSpanProcessor,
  ParentBasedSampler,
  StackContextManager,
  TraceIdRatioBasedSampler,
  TracerProvider,
  type ReadableSpan,
  type Span,
  type SpanProcessor,
} from "@opentelemetry/sdk-trace";
import { onCLS, onINP, onLCP, type Metric } from "web-vitals";

// Same-origin collector path proxied by nginx; the browser never holds a
// Grafana credential and needs no CORS.
const OTLP_PATH = "/otlp/v1/traces";
const URL_ATTRIBUTES = ["http.url", "url.full", "http.target", "url.path"];

/** Keep origin and path only: query strings and fragments can carry codes or tokens. */
export function safeUrl(value: string, base = window.location.origin): string {
  try {
    const url = new URL(value, base);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

/** Scrubs URLs while the span can still change, before it is exported. */
export const redactUrls: SpanProcessor = {
  onStart: () => undefined,
  onEnding: (span: Span) => {
    for (const key of URL_ATTRIBUTES) {
      const value = (span as unknown as ReadableSpan).attributes[key];
      if (typeof value === "string")
        span.setAttribute(
          key,
          key.endsWith("path") ? value.split("?")[0] : safeUrl(value),
        );
    }
  },
  onEnd: () => undefined,
  forceFlush: () => Promise.resolve(),
  shutdown: () => Promise.resolve(),
};

let started = false;

export function startTelemetry(rate: number): void {
  if (started) return;
  started = true;
  const provider = new TracerProvider({
    resource: resourceFromAttributes({
      "service.name": "securehub-web",
      "service.namespace": "securehub",
    }),
    sampler: new ParentBasedSampler({
      root: new TraceIdRatioBasedSampler(rate),
    }),
    spanProcessors: [
      redactUrls,
      new BatchSpanProcessor({
        exporter: new OTLPTraceExporter({
          url: `${window.location.origin}${OTLP_PATH}`,
        }),
      }),
    ],
  });
  context.setGlobalContextManager(new StackContextManager().enable());
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  trace.setGlobalTracerProvider(provider);

  registerInstrumentations({
    tracerProvider: provider,
    instrumentations: [
      new DocumentLoadInstrumentation(),
      // Same-origin /api calls carry traceparent by default; never trace the exporter itself.
      new FetchInstrumentation({
        ignoreUrls: [/\/otlp\//],
        clearTimingResources: true,
      }),
    ],
  });

  const tracer = provider.getTracer("securehub-web");
  const recordVital = (metric: Metric) => {
    tracer
      .startSpan(`web-vital ${metric.name}`, {
        attributes: {
          "web_vital.name": metric.name,
          "web_vital.value": metric.value,
          "web_vital.rating": metric.rating,
          "url.path": window.location.pathname,
        },
      })
      .end();
  };
  onLCP(recordVital);
  onINP(recordVital);
  onCLS(recordVital);
  // Flush queued spans when the tab is hidden; the page may never come back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void provider.forceFlush();
  });
}
