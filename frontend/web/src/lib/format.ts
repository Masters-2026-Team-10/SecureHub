const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

export function relativeTime(value: string | Date, now = Date.now()) {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "Unknown time";
  const seconds = Math.round((time - now) / 1000);
  if (Math.abs(seconds) < 45) return "just now";
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size || unit === "minute")
      return relative.format(Math.round(seconds / size), unit);
  }
  return relative.format(seconds, "second");
}

export function absoluteTime(value: string | Date) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown time" : date.toLocaleString();
}

export function elapsed(value: string | Date, now = Date.now()) {
  const seconds = Math.max(
    0,
    Math.round((now - new Date(value).getTime()) / 1000),
  );
  if (Number.isNaN(seconds)) return "";
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d`;
}

export function titleCase(value: string) {
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

export function accountLabel(displayName: string | undefined, email: string) {
  const name = displayName?.trim();
  return name || email.trim() || "Signed-in account";
}

export function accountInitial(label: string) {
  const match = label.match(/\p{L}|\p{N}/u);
  return (match?.[0] ?? "?").toUpperCase();
}

export function projectRoleLabel(role: string) {
  if (role === "OWNER") return "Owner";
  if (role === "EDITOR") return "Editor";
  if (role === "VIEWER") return "Viewer";
  return titleCase(role);
}

const SCANNER_NAMES: Record<string, string> = {
  semgrep: "Semgrep",
  zap: "ZAP",
  trivy: "Trivy",
  bandit: "Bandit",
};

export function scannerName(scanner: string) {
  return SCANNER_NAMES[scanner.toLowerCase()] ?? titleCase(scanner);
}

export const REVIEW_STATE_LABELS = {
  NEEDS_REVIEW: "Needs review",
  TO_FIX: "To fix",
  ACCEPTED: "Accepted",
} as const;
