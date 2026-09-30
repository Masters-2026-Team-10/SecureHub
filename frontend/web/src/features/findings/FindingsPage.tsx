import { useEffect, useState } from "react";
import { DEMO } from "../../types/common";
import { FindingList } from "./FindingList";
import { FindingDetail } from "./FindingDetail";

export function Findings({
  findings,
  search = "",
  scan = null,
  clearScan,
  role,
  members = [],
  api,
  reload,
}: any) {
  const [filter, setFilter] = useState("ALL"), [localQuery,setLocalQuery]=useState(""), [findingSort,setFindingSort]=useState("severity");
  const scanFindings = scan
      ? findings.filter((f: any) => String(f.scanId) === String(scan.id))
      : findings,
    [selected, setSelected] = useState<any>(scanFindings[0]),
    searched = scanFindings.filter((f: any) =>
      (f.title + f.ruleId + f.location + (f.assignee || ""))
        .toLowerCase()
        .includes((localQuery || search).toLowerCase()),
    ),
    filtered = searched.filter(
      (f: any) => filter === "ALL" || f.reviewState === filter,
    ).sort((a:any,b:any)=>String(a[findingSort]||"").localeCompare(String(b[findingSort]||"")));
  useEffect(
    () =>
      setSelected(
        filtered.find((f: any) => f.id === selected?.id) || filtered[0],
      ),
    [scan?.id, findings, filter],
  );
  const exportFindings = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      projectId: localStorage.project || DEMO,
      scanId: scan?.id || null,
      reviewState: filter,
      count: filtered.length,
      findings: filtered,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `securehub-findings-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const filters = [
    ["ALL", "All"],
    ["NEEDS_REVIEW", "Needs review"],
    ["TO_FIX", "To fix"],
    ["ACCEPTED", "Accepted"],
  ];
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Findings</h1>
          <p>Review normalized scanner evidence and remediation status.</p>
        </div>
        <button className="secondary" onClick={exportFindings}>
          Export ({filtered.length})
        </button>
      </div>
      {scan && (
        <div
          className={"alert " + (scan.status === "FAILED" ? "danger" : "info")}
        >
          <b>
            {scan.targetType} scan {scan.status.toLowerCase()} ·{" "}
            {scan.findingCount || 0} finding(s)
          </b>
          <p>
            {scan.failureReason ||
              (scan.status === "FAILED"
                ? "No diagnostic was recorded for this older failed scan. Start a new scan to capture the failure reason."
                : scan.findingCount
                  ? "Select a finding below to inspect the scanner evidence."
                  : "The scanner completed without producing normalized findings.")}
          </p>
          <button className="secondary" onClick={clearScan}>
            Show all project findings
          </button>
        </div>
      )}
      <div className="findinglayout">
        <section className="card findinglist">
          <div className="tabletools"><input value={localQuery} onChange={(e)=>setLocalQuery(e.target.value)} placeholder="Filter findings…"/><select value={findingSort} onChange={(e)=>setFindingSort(e.target.value)}><option value="severity">Sort by severity</option><option value="title">Sort by title</option><option value="reviewState">Sort by review state</option><option value="assignee">Sort by assignee</option></select></div>
          <div className="filters">
            {filters.map(([value, label]) => (
              <button
                key={value}
                className={filter === value ? "active" : ""}
                onClick={() => setFilter(value)}
              >
                {label}{" "}
                {
                  searched.filter(
                    (f: any) => value === "ALL" || f.reviewState === value,
                  ).length
                }
              </button>
            ))}
          </div>
          <FindingList findings={filtered} selectedId={selected?.id} onSelect={setSelected} />
        </section>
        <FindingDetail
          finding={selected}
          role={role}
          members={members}
          api={api}
          reload={reload}
        />
      </div>
    </>
  );
}
