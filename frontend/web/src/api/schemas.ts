export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`The API returned an invalid ${field}.`);
  }
  return value;
}

export function parseCurrentUser(value: unknown): {
  id: string;
  email: string;
  displayName: string;
  provider?: string;
} {
  if (!isRecord(value))
    throw new Error("The authentication service returned an invalid user.");
  return {
    id: requireString(value.id, "user ID"),
    email: requireString(value.email, "email address"),
    displayName: requireString(value.displayName, "display name"),
    provider: typeof value.provider === "string" ? value.provider : undefined,
  };
}
