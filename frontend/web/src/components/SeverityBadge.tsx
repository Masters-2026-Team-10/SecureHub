import { scannerName } from "../lib/format";

export type SeverityLevel =
  "critical" | "high" | "medium" | "low" | "info" | "unmapped";

const LEVELS: Record<string, SeverityLevel> = {
  CRITICAL: "critical",
  HIGH: "high",
  ERROR: "high",
  MEDIUM: "medium",
  WARNING: "medium",
  LOW: "low",
  INFO: "info",
  INFORMATIONAL: "info",
};

export const SEVERITY_LABELS: Record<SeverityLevel, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Info",
  unmapped: "Unmapped",
};

export const SEVERITY_LEVELS = Object.keys(SEVERITY_LABELS) as SeverityLevel[];

export function severityLevel(native: string): SeverityLevel {
  return LEVELS[native.toUpperCase()] ?? "unmapped";
}

export function SeverityShape({ level }: { level: SeverityLevel }) {
  return (
    <svg
      className="sev-shape"
      viewBox="0 0 12 12"
      width="12"
      height="12"
      aria-hidden="true"
    >
      {level === "critical" && (
        <polygon points="3.5,0.5 8.5,0.5 11.5,3.5 11.5,8.5 8.5,11.5 3.5,11.5 0.5,8.5 0.5,3.5" />
      )}
      {level === "high" && <polygon points="6,0.8 11.6,11 0.4,11" />}
      {level === "medium" && <polygon points="6,0.4 11.6,6 6,11.6 0.4,6" />}
      {level === "low" && <circle cx="6" cy="6" r="4.6" className="outline" />}
      {(level === "info" || level === "unmapped") && (
        <rect x="1.4" y="1.4" width="9.2" height="9.2" className="outline" />
      )}
    </svg>
  );
}

export function SeverityBadge({
  severity,
  scanner,
  showNative = "when-different",
}: {
  severity: string;
  scanner?: string;
  showNative?: "always" | "when-different" | "never";
}) {
  const level = severityLevel(severity);
  const label = SEVERITY_LABELS[level];
  const native = severity.toUpperCase();
  const withNative =
    showNative === "always" ||
    (showNative === "when-different" && native !== label.toUpperCase());
  return (
    <span className={`sev sev-${level}`}>
      <SeverityShape level={level} />
      <span>{label}</span>
      {withNative && (
        <span className="sev-native">
          · {scanner ? `${scannerName(scanner)} ` : ""}
          {native}
        </span>
      )}
    </span>
  );
}
