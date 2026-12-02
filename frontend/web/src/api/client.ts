const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS", "TRACE"]);
const CSRF_EXEMPT_PATHS = new Set([
  "/v1/auth/login",
  "/v1/auth/cognito/session",
  "/v1/auth/password/forgot",
  "/v1/auth/password/reset",
]);

let csrfToken: string | null = null;
let csrfAcquisition: Promise<void> | null = null;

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
  csrfToken = null;
}

export function acquireCsrfToken(): Promise<void> {
  if (csrfAcquisition) return csrfAcquisition;
  const acquisition = apiRequest<{ csrfToken: string }>(
    "/v1/auth/csrf-token",
    {},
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
      csrfToken = token;
    })
    .finally(() => {
      csrfAcquisition = null;
    });
  csrfAcquisition = acquisition;
  return acquisition;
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
): Promise<void> {
  if (
    SAFE_METHODS.has(method) ||
    CSRF_EXEMPT_PATHS.has(path) ||
    csrfToken ||
    hasBearerCredential(headers)
  ) {
    return;
  }
  await acquireCsrfToken();
}

export async function apiRequest<T = unknown>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {},
  signal?: AbortSignal,
  parse?: (value: unknown) => T,
): Promise<T> {
  const { timeoutMs, ...requestOptions } = options;
  const method = (options.method ?? "GET").toUpperCase();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  await ensureCsrfToken(path, method, headers);
  if (!SAFE_METHODS.has(method) && !CSRF_EXEMPT_PATHS.has(path) && csrfToken) {
    headers["X-CSRF-Token"] = csrfToken;
  }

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
    if (response.status === 401) clearCsrfToken();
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
