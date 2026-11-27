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

function getApiBaseUrl(): string {
  // Use VITE_API_URL if set (e.g., in production), otherwise use same-origin /api
  return import.meta.env.VITE_API_URL ?? "/api";
}

export async function apiRequest<T = unknown>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {},
  signal?: AbortSignal,
  parse?: (value: unknown) => T,
): Promise<T> {
  const { timeoutMs, ...requestOptions } = options;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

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
  const baseUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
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
