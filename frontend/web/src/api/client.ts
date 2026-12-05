const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS", "TRACE"]);
const CSRF_EXEMPT_PATHS = new Set([
  "/v1/auth/login",
  "/v1/auth/cognito/session",
  "/v1/auth/password/forgot",
  "/v1/auth/password/reset",
]);

let csrfToken: string | null = null;
let csrfGeneration = 0;
let csrfAcquisition: Promise<void> | null = null;
let csrfAcquisitionGeneration = 0;

export type ApiErrorKind =
  | "network"
  | "timeout"
  | "validation"
  | "authentication"
  | "authorization"
  | "not-found"
  | "rate-limit"
  | "server"
  | "unexpected";

function errorKind(status: number): ApiErrorKind {
  if (status === 401) return "authentication";
  if (status === 403) return "authorization";
  if (status === 404) return "not-found";
  if (status === 408 || status === 504) return "timeout";
  if (status === 422 || status === 400) return "validation";
  if (status === 429) return "rate-limit";
  return status >= 500 ? "server" : "unexpected";
}

/** Header carrying the session-bound proof required on unsafe requests. */
export const CSRF_HEADER = "X-CSRF-Token";

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Sign-in and credential-recovery exchanges run before the session the proof
// derives from exists, so they never trigger an acquisition of their own. A
// proof acquired earlier is still attached when present.
const CSRF_BOOTSTRAP_EXEMPT_PREFIX = "/v1/auth/";

let csrfProof: string | null = null;
let csrfRequest: Promise<void> | null = null;
// Bumped when the session ends so a proof still in flight cannot be cached
// against the session that replaced it.
let csrfGeneration = 0;

/** Drop the cached proof when the session ends. */
export function clearCsrfProof(): void {
  csrfProof = null;
  csrfRequest = null;
  csrfGeneration += 1;
}

/**
 * Acquire the session-bound CSRF proof once per page load. Unauthenticated
 * callers have no proof to send, so a failure here is not an error.
 */
export function ensureCsrfProof(): Promise<void> {
  if (csrfProof) return Promise.resolve();
  if (csrfRequest) return csrfRequest;
  const generation = csrfGeneration;
  csrfRequest = apiRequest<{ token?: unknown }>("/v1/auth/csrf")
    .then((body) => {
      if (
        generation === csrfGeneration &&
        body &&
        typeof body.token === "string" &&
        body.token
      )
        csrfProof = body.token;
    })
    .catch(() => undefined)
    .finally(() => {
      if (generation === csrfGeneration) csrfRequest = null;
    });
  return csrfRequest;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly kind: ApiErrorKind = status === null
      ? "unexpected"
      : errorKind(status),
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function clearCsrfToken(): void {
  // Invalidate the generation so later callers cannot reuse an older acquisition,
  // and stale success or cleanup callbacks cannot update the current token.
  csrfGeneration += 1;
  csrfToken = null;
  csrfAcquisition = null;
  csrfAcquisitionGeneration = csrfGeneration;
}

export function acquireCsrfToken(): Promise<void> {
  // Preserve shared acquisition within each generation.
  const currentGeneration = csrfGeneration;
  if (csrfAcquisition && csrfAcquisitionGeneration === currentGeneration) {
    return csrfAcquisition;
  }

  const rawAcquisition = apiRequest<{ csrfToken: string }>(
    "/v1/auth/csrf-token",
    { timeoutMs: 10000 },
    undefined,
    (value) => {
      if (typeof value !== "object" || value === null) {
        throw new Error("Missing CSRF token");
      }
      const token = (value as { csrfToken?: unknown }).csrfToken;
      if (
        typeof token !== "string" ||
        token.length === 0 ||
        token.length > 128
      ) {
        throw new Error("Invalid CSRF token");
      }
      return { csrfToken: token };
    },
  )
    .then(({ csrfToken: token }) => {
      // Only update the shared cache if this acquisition is still in the current generation.
      if (csrfGeneration === currentGeneration) {
        csrfToken = token;
      }
    })
    .finally(() => {
      // Only clear the acquisition if we are still in the same generation.
      if (csrfGeneration === currentGeneration && csrfAcquisition === wrapped) {
        csrfAcquisition = null;
      }
    });

  // If the generation changes while this acquisition is waiting, discard its
  // (possibly stale or failed) result and join the current acquisition instead.
  const wrapped = rawAcquisition.then(
    () => {
      if (csrfGeneration !== currentGeneration) {
        return acquireCsrfToken();
      }
    },
    (error) => {
      if (csrfGeneration !== currentGeneration) {
        return acquireCsrfToken();
      }
      throw error;
    },
  );

  csrfAcquisition = wrapped;
  csrfAcquisitionGeneration = currentGeneration;
  return wrapped;
}

function hasBearerCredential(headers: Record<string, string>): boolean {
  return Object.entries(headers).some(
    ([name, value]) =>
      name.toLowerCase() === "authorization" && /^bearer\s+/i.test(value),
  );
}

async function ensureCsrfToken(
  path: string,
  method: string,
  headers: Record<string, string>,
  signal?: AbortSignal,
): Promise<void> {
  if (
    SAFE_METHODS.has(method) ||
    CSRF_EXEMPT_PATHS.has(path) ||
    csrfToken ||
    hasBearerCredential(headers)
  ) {
    return;
  }
  const acquisition = acquireCsrfToken();
  if (signal) {
    await Promise.race([
      acquisition,
      new Promise<void>((_, reject) => {
        if (signal.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        const handler = () => reject(new DOMException("Aborted", "AbortError"));
        signal.addEventListener("abort", handler, { once: true });
      }),
    ]);
  } else {
    await acquisition;
  }
  if (!csrfToken) {
    throw new Error("CSRF token acquisition failed");
  }
}

export async function apiRequest<T = unknown>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {},
  signal?: AbortSignal,
  parse?: (value: unknown) => T,
  _csrfRetried = false,
): Promise<T> {
  const { timeoutMs, ...requestOptions } = options;
  const method = (options.method ?? "GET").toUpperCase();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (unsafe && csrfProof) headers[CSRF_HEADER] = csrfProof;

  // Caller timeout and cancellation start before proof acquisition so a
  // deadline or cancellation stops this request from waiting. The shared
  // acquisition keeps running for other requests.
  const controller = new AbortController();
  const sourceSignal = signal ?? options.signal;
  const abort = () => controller.abort();
  sourceSignal?.addEventListener("abort", abort, { once: true });
  if (sourceSignal?.aborted) controller.abort();
  let timedOut = false;
  const timer =
    timeoutMs === undefined
      ? undefined
      : window.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs);

  try {
    await ensureCsrfToken(path, method, headers, controller.signal);
  } catch (problem) {
    sourceSignal?.removeEventListener("abort", abort);
    if (timer !== undefined) window.clearTimeout(timer);
    if (timedOut)
      throw new ApiError(
        "The request timed out. Please try again.",
        null,
        "timeout",
      );
    if (sourceSignal?.aborted) throw problem;
    throw problem;
  }
  if (!SAFE_METHODS.has(method) && !CSRF_EXEMPT_PATHS.has(path) && csrfToken) {
    headers["X-CSRF-Token"] = csrfToken;
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...requestOptions,
      credentials: "include",
      signal: controller.signal,
      headers,
    });
  } catch (problem) {
    if (timedOut)
      throw new ApiError(
        "The request timed out. Please try again.",
        null,
        "timeout",
      );
    if (sourceSignal?.aborted) throw problem;
    throw new ApiError(
      "Unable to reach SecureHub. Check your connection and try again.",
      null,
      "network",
    );
  } finally {
    sourceSignal?.removeEventListener("abort", abort);
    if (timer !== undefined) window.clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status === 401) clearCsrfToken();
    const body = (await response.json().catch(() => null)) as {
      detail?: unknown;
    } | null;
    const detail = body?.detail;
    // Detect a 403 CSRF validation failure and retry once after reacquiring.
    if (
      response.status === 403 &&
      typeof detail === "string" &&
      detail.toLowerCase().includes("csrf") &&
      !_csrfRetried
    ) {
      clearCsrfToken();
      await acquireCsrfToken();
      return apiRequest<T>(path, options, signal, parse, true);
    }
    const firstIssue = Array.isArray(detail)
      ? (detail[0] as { msg?: unknown } | undefined)?.msg
      : undefined;
    const message =
      typeof detail === "string"
        ? detail
        : typeof firstIssue === "string"
          ? firstIssue
          : response.statusText || "Request failed";
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  try {
    const body: unknown = await response.json();
    return parse ? parse(body) : (body as T);
  } catch {
    throw new ApiError(
      "SecureHub returned an invalid response.",
      response.status,
      "unexpected",
    );
  }
}
