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

export async function apiRequest<T = unknown>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {},
  signal?: AbortSignal,
  parse?: (value: unknown) => T,
): Promise<T> {
  const { timeoutMs, ...requestOptions } = options;
  const unsafe = UNSAFE_METHODS.has(
    (requestOptions.method ?? "GET").toUpperCase(),
  );
  if (unsafe && !csrfProof && !path.startsWith(CSRF_BOOTSTRAP_EXEMPT_PREFIX)) {
    await ensureCsrfProof();
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (unsafe && csrfProof) headers[CSRF_HEADER] = csrfProof;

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
    const body = (await response.json().catch(() => null)) as {
      detail?: unknown;
    } | null;
    const detail = body?.detail;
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
