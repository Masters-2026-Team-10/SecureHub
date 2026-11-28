import { memo } from "react";
import { ChevronRight } from "lucide-react";
import { SeverityBadge } from "../../components/SeverityBadge";
import { REVIEW_STATE_LABELS, scannerName } from "../../lib/format";
import type { Finding } from "../../types/domain";

// Memoised: typing in the search box re-renders the page, not thousands of rows.
export const FindingList = memo(function FindingList({
  findings,
  selectedId,
  empty = "No findings match the current project and search.",
  onSelect,
}: {
  findings: Finding[];
  selectedId?: string;
  empty?: string;
  onSelect: (finding: Finding) => void;
}) {
  if (!findings.length) return <div className="empty">{empty}</div>;
  return (
    <div className="findings-rows">
      <div className="findings-listhead" aria-hidden="true">
        <span>Severity</span>
        <span>Title</span>
        <span>Scanner</span>
        <span>State</span>
        <span />
      </div>
      {findings.map((finding) => (
        <button
          key={finding.id}
          type="button"
          className={
            selectedId === finding.id ? "findingrow active" : "findingrow"
          }
          onClick={() => onSelect(finding)}
          title={finding.location || finding.title}
        >
          <SeverityBadge severity={finding.severity} showNative="never" />
          <b className="title">{finding.title}</b>
          <span className="scanner">{scannerName(finding.scanner)}</span>
          <span className="state">
            {REVIEW_STATE_LABELS[finding.reviewState]}
          </span>
          <ChevronRight className="chev" size={16} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
});
