import { useCallback, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  FileSearch,
} from "lucide-react";
import { useSearchParams } from "react-router";
import { DetailDrawer } from "../../components/DetailDrawer";
import { IconAction } from "../../components/IconAction";
import { StatusBadge } from "../../components/StatusBadge";
import type { Repository, Scan, ScannerWarnings } from "../../types/domain";

/** Shows the current sort direction; the column's aria-sort carries it for screen readers. */
function SortIcon({
  active,
  descending,
}: {
  active: boolean;
  descending: boolean;
}) {
  const Icon = !active ? ArrowUpDown : descending ? ArrowDown : ArrowUp;
  return (
    <Icon
      size={14}
      aria-hidden="true"
      className={active ? "sorticon active" : "sorticon"}
    />
  );
}

function targetLabel(scan: Scan, repositories: Repository[]) {
  const repository = repositories.find(
    (item) => String(item.id) === String(scan.target),
  );
  // A SAST scan stores its repository id as the target, so every scan of the
  // same source carries the same UUID. Show the name; keep the clone URL as a
  // hover hint instead of repeating an internal id under each row.
  if (!repository) return { label: scan.target, tooltip: "" };
  return { label: repository.name, tooltip: repository.cloneUrl };
}

function findingsTotal(scan: Scan) {
  return scan.findingCount || 0;
}

function canOpenFindings(scan: Scan) {
  return (
    (scan.status === "SUCCEEDED" || scan.status === "INCOMPLETE") &&
    findingsTotal(scan) > 0
  );
}

/** Describe non-fatal scanner warnings without implying the scan failed. */
function coverageWarning(warnings: ScannerWarnings) {
  const parts: string[] = [];
  if (warnings.syntax)
    parts.push(
      `${warnings.syntax} ${warnings.syntax === 1 ? "file" : "files"} could not be fully parsed`,
    );
  if (warnings.timeouts)
    parts.push(
      `${warnings.timeouts} rule ${warnings.timeouts === 1 ? "timeout" : "timeouts"}`,
    );
  if (warnings.other)
    parts.push(
      `${warnings.other} other scanner ${warnings.other === 1 ? "warning" : "warnings"}`,
    );
  const detail = parts.length ? `: ${parts.join(", ")}` : "";
  return `${warnings.count} scanner ${warnings.count === 1 ? "warning" : "warnings"}${detail}.`;
}

export function ScanHistory({
  scans,
  repositories = [],
  onView,
  compact = false,
}: {
  scans: Scan[];
  repositories?: Repository[];
  onView?: (scan: Scan) => void;
  compact?: boolean;
}) {
  const [query, setQuery] = useState(""),
    [sortKey, setSortKey] = useState<keyof Scan>("createdAt"),
    [descending, setDescending] = useState(true),
    [searchParams, setSearchParams] = useSearchParams();
  const selected = scans.find(
    (scan) => scan.id === searchParams.get("scanDetail"),
  );
  const closeDetail = useCallback(
    () =>
      setSearchParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("scanDetail");
        return next;
      }),
    [setSearchParams],
  );
  const openDetail = (scan: Scan) =>
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set("scanDetail", scan.id);
      return next;
    });
  const rows = [...scans]
    .filter((s) =>
      `${s.target} ${s.targetType} ${s.status}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort((a, b) => {
      const value = String(a[sortKey] ?? "").localeCompare(
        String(b[sortKey] ?? ""),
        undefined,
        { numeric: true },
      );
      return descending ? -value : value;
    });
  const ariaSort = (key: keyof Scan) =>
    sortKey === key ? (descending ? "descending" : "ascending") : "none";
  const sort = (key: keyof Scan) => {
    if (sortKey === key) setDescending(!descending);
    else {
      setSortKey(key);
      setDescending(false);
    }
  };
  return (
    <>
      <div className="tabletools">
        <input
          aria-label="Filter scans"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter scans…"
        />
        <span>
          {rows.length} of {scans.length} loaded
          {scans.length >= 100 ? " (latest 100 returned)" : ""}
        </span>
      </div>
      <p className="field-hint">
        The server returns at most the latest 100 scans. Counts and filters
        apply to this loaded list, not an all-time total.
      </p>
      <div className="table-scroll">
        <table className={`scantable stacktable${compact ? " compact" : ""}`}>
          <thead>
            <tr>
              <th aria-sort={ariaSort("createdAt")}>
                <button className="sorthead" onClick={() => sort("createdAt")}>
                  Date
                  <SortIcon
                    active={sortKey === "createdAt"}
                    descending={descending}
                  />
                </button>
              </th>
              <th aria-sort={ariaSort("target")}>
                <button className="sorthead" onClick={() => sort("target")}>
                  Target
                  <SortIcon
                    active={sortKey === "target"}
                    descending={descending}
                  />
                </button>
              </th>
              <th aria-sort={ariaSort("targetType")}>
                <button className="sorthead" onClick={() => sort("targetType")}>
                  Type
                  <SortIcon
                    active={sortKey === "targetType"}
                    descending={descending}
                  />
                </button>
              </th>
              <th aria-sort={ariaSort("status")}>
                <button className="sorthead" onClick={() => sort("status")}>
                  Status
                  <SortIcon
                    active={sortKey === "status"}
                    descending={descending}
                  />
                </button>
              </th>
              <th aria-sort={ariaSort("findingCount")}>
                <button
                  className="sorthead"
                  onClick={() => sort("findingCount")}
                >
                  Findings
                  <SortIcon
                    active={sortKey === "findingCount"}
                    descending={descending}
                  />
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((s) => {
                const target = targetLabel(s, repositories);
                return (
                  <tr key={s.id}>
                    <td data-label="Date">
                      {new Date(s.createdAt).toLocaleString()}
                    </td>
                    <td className="clip" data-label="Target">
                      <button
                        className="linkbutton"
                        onClick={() => openDetail(s)}
                        aria-label={`${target.label}, inspect scan`}
                        title={target.tooltip || undefined}
                      >
                        {target.label}
                      </button>
                    </td>
                    <td data-label="Type">{s.targetType}</td>
                    <td data-label="Status">
                      <StatusBadge status={s.status} since={s.createdAt} />
                    </td>
                    <td data-label="Findings">
                      <div className="findings-cell">
                        <span>{findingsTotal(s)}</span>
                        {canOpenFindings(s) && onView && (
                          <IconAction
                            label={`View results (${findingsTotal(s)})`}
                            onClick={() => onView(s)}
                          >
                            <FileSearch size={16} />
                          </IconAction>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td className="emptycell" colSpan={5}>
                  {scans.length
                    ? "No scans match the current filter."
                    : "No scans have been requested."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {selected && (
        <DetailDrawer title={`Scan ${selected.id}`} onClose={closeDetail}>
          <div className="detailhead">
            <div>
              <span className="overline dark">SCAN ACTIVITY</span>
              <h2>{selected.target}</h2>
              <p>
                {selected.targetType} · {selected.id}
              </p>
            </div>
            <StatusBadge status={selected.status} />
          </div>
          <dl className="drawer-facts">
            <dt>Requested</dt>
            <dd>{new Date(selected.createdAt).toLocaleString()}</dd>
            <dt>Completed</dt>
            <dd>
              {selected.completedAt
                ? new Date(selected.completedAt).toLocaleString()
                : "Pending"}
            </dd>
            <dt>Findings</dt>
            <dd>{findingsTotal(selected)}</dd>
          </dl>
          {selected.scannerWarnings && (
            <div className="alert warn" role="status">
              <b>Completed with scanner warnings</b>
              <p>
                {coverageWarning(selected.scannerWarnings)} Findings may not
                cover those files.
              </p>
            </div>
          )}
          {selected.failureReason && (
            <div
              className={
                selected.status === "FAILED" ? "alert danger" : "alert warn"
              }
            >
              <b>
                {selected.status === "FAILED"
                  ? "Scan failed"
                  : "Coverage warning"}
              </b>
              <p>{selected.failureReason}</p>
            </div>
          )}
          {["QUEUED", "RUNNING"].includes(selected.status) && (
            <div className="alert info" role="status">
              {selected.status === "QUEUED"
                ? "Waiting for a scanner worker."
                : "Scanner is running. Status updates automatically."}
            </div>
          )}
          {canOpenFindings(selected) && onView && (
            <button
              className="primary"
              onClick={() => {
                closeDetail();
                onView(selected);
              }}
            >
              Open scan results
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
        </DetailDrawer>
      )}
    </>
  );
}
