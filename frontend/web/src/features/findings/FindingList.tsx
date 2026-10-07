import { SecurityIdentifiers } from "./SecurityIdentifiers";
import type { Finding } from "../../types/domain";

export function FindingList({
  findings,
  selectedId,
  onSelect,
}: {
  findings: Finding[];
  selectedId?: string;
  onSelect: (finding: Finding) => void;
}) {
  if (!findings.length)
    return (
      <div className="empty">
        No findings match the current project and search.
      </div>
    );
  return (
    <>
      {findings.map((finding) => (
        <button
          key={finding.id}
          className={selectedId === finding.id ? "finding active" : "finding"}
          onClick={() => onSelect(finding)}
        >
          <span className={`sev ${finding.severity.toLowerCase()}`}>
            {finding.severity}
          </span>
          <div>
            <b>{finding.title}</b>
            <small>
              {finding.scanner} · Rule {finding.ruleId}
            </small>
            <small className="findinglocation">
              {finding.location || "No location"}
            </small>
            <SecurityIdentifiers finding={finding} />
          </div>
          <em>{finding.reviewState.replace("_", " ")}</em>
        </button>
      ))}
    </>
  );
}
