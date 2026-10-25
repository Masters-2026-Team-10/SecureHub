import type { Finding, Scan } from "../../types/domain";

export type FindingScanType = "SAST" | "DAST" | "OTHER";

const SCANNER_TYPE: Record<string, FindingScanType> = {
  semgrep: "SAST",
  zap: "DAST",
};

export function findingScanType(
  finding: Finding,
  scans: Scan[] = [],
): FindingScanType {
  const scan = scans.find((item) => String(item.id) === String(finding.scanId));
  if (scan?.targetType === "SAST" || scan?.targetType === "DAST") {
    return scan.targetType;
  }
  return SCANNER_TYPE[finding.scanner?.toLowerCase() || ""] || "OTHER";
}
