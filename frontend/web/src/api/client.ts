export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T = unknown>(
  path: string,
  options: RequestInit = {},
  signal?: AbortSignal,
  parse?: (value: unknown) => T,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: "include",
    signal: signal ?? options.signal,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: unknown } | null;
    const message = typeof body?.detail === "string" ? body.detail : response.statusText || "Request failed";
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  const body: unknown = await response.json();
  return parse ? parse(body) : body as T;
}
