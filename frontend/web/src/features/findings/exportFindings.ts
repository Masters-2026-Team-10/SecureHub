import { REVIEW_STATE_LABELS, scannerName } from "../../lib/format";
import {
  downloadCsv,
  downloadJson,
  downloadPdf,
  type ExportFormat,
} from "../../lib/exportReport";
import type { Finding, Scan } from "../../types/domain";

export interface FindingAnalysis {
  status?: string;
  provider?: string;
  model?: string;
  result?: {
    summary?: string;
    rationale?: string;
    remediation?: string[];
    verification?: string[];
    falsePositiveAssessment?: string;
    risk?: string;
  };
}

export function findingExportRow(
  finding: Finding,
  scan: Scan | undefined,
  analysis: FindingAnalysis | null,
) {
  const result = analysis?.result;
  return {
    id: finding.id,
    title: finding.title,
    severity: finding.severity,
    reviewState: REVIEW_STATE_LABELS[finding.reviewState],
    assignee: finding.assignee || "",
    scanner: scannerName(finding.scanner),
    ruleId: finding.ruleId,
    location: finding.location || "",
    scanId: finding.scanId,
    scanType: scan?.targetType || "",
    scanStatus: scan?.status || "",
    scanTarget: scan?.target || "",
    evidence: finding.evidence || {},
    aiProvider: analysis?.provider || "",
    aiModel: analysis?.model || "",
    aiSummary: result?.summary || "",
    aiRationale: result?.rationale || "",
    aiRemediation: (result?.remediation || []).join(" | "),
    aiVerification: (result?.verification || []).join(" | "),
    aiFalsePositive: result?.falsePositiveAssessment || "",
    aiRisk: result?.risk || "",
  };
}

export function downloadFindingExport(
  format: ExportFormat,
  filenameBase: string,
  payload: {
    title: string;
    exportedAt: string;
    scope: Record<string, unknown>;
    rows: ReturnType<typeof findingExportRow>[];
  },
) {
  if (format === "json") {
    downloadJson(`${filenameBase}.json`, payload);
    return;
  }
  if (format === "csv") {
    downloadCsv(
      `${filenameBase}.csv`,
      payload.rows.map((row) => ({
        ...row,
        evidence: JSON.stringify(row.evidence),
      })),
    );
    return;
  }
  const lines = payload.rows.flatMap((row, index) => [
    `${index + 1}. ${row.title}`,
    `Scanner: ${row.scanner} · ${row.severity} · ${row.reviewState}`,
    `Rule: ${row.ruleId} · Location: ${row.location || "Not supplied"}`,
    `Scan: ${row.scanType} ${row.scanId} · ${row.scanStatus} · ${row.scanTarget}`,
    `Evidence: ${JSON.stringify(row.evidence)}`,
    row.aiSummary
      ? `AI advisory (${row.aiProvider} ${row.aiModel}): ${row.aiSummary} ${row.aiRationale}`
      : "AI advisory: none stored",
    "",
  ]);
  downloadPdf(`${filenameBase}.pdf`, payload.title, [
    `Exported ${payload.exportedAt}`,
    `Rows ${payload.rows.length}`,
    "",
    ...lines,
  ]);
}
