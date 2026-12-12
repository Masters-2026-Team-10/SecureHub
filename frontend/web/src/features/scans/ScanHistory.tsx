import { useCallback, useMemo, useState } from "react";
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
import { ACTIVE_SCAN_STATUSES } from "../../types/domain";
import type {
  Repository,
  Scan,
  ScanStatus,
  ScannerWarnings,
} from "../../types/domain";
import "./Scans.css";

const scanDateFormatter = new Intl.DateTimeFormat(undefined, {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

// The API finalises queued scans at once and asks running ones to stop; a scan
// already importing results cannot be cancelled.
const CANCELLABLE_STATUSES: ReadonlySet<ScanStatus> = new Set([
  "QUEUED",
  "RUNNING",
  "RETRY_WAIT",
]);
const COMPLETED_STATUSES: ReadonlySet<ScanStatus> = new Set([
  "SUCCEEDED",
  "CANCELLED",
]);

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
  scanClockNow,
  repositories = [],
  onView,
  onCancel,
  compact = false,
}: {
  scans: Scan[];
  scanClockNow?: number;
  repositories?: Repository[];
  onView?: (scan: Scan) => void;
  /** Present only for roles allowed to cancel scans. */
  onCancel?: (scan: Scan) => Promise<void>;
  compact?: boolean;
}) {
  const [cancellingId, setCancellingId] = useState("");
  const cancel = async (scan: Scan) => {
    if (!onCancel || cancellingId) return;
    setCancellingId(scan.id);
    try {
      await onCancel(scan);
    } finally {
      setCancellingId("");
    }
  };
  const [query, setQuery] = useState(""),
    [statusFilter, setStatusFilter] = useState<
      "ALL" | "ACTIVE" | "ATTENTION" | "COMPLETED"
    >("ALL"),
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
  const statusCounts = useMemo(
    () => ({
      active: scans.filter((scan) => ACTIVE_SCAN_STATUSES.has(scan.status))
        .length,
      attention: scans.filter(
        (scan) => scan.status === "FAILED" || scan.status === "INCOMPLETE",
      ).length,
      completed: scans.filter((scan) => COMPLETED_STATUSES.has(scan.status))
        .length,
    }),
    [scans],
  );
  const rows = [...scans]
    .filter((scan) => {
      const matchesQuery = `${scan.target} ${scan.targetType} ${scan.status}`
        .toLowerCase()
        .includes(query.toLowerCase());
      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && ACTIVE_SCAN_STATUSES.has(scan.status)) ||
        (statusFilter === "ATTENTION" &&
          (scan.status === "FAILED" || scan.status === "INCOMPLETE")) ||
        (statusFilter === "COMPLETED" && COMPLETED_STATUSES.has(scan.status));
      return matchesQuery && matchesStatus;
    })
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
      {!compact && (
        <div className="scan-history-header">
          <div>
            <h2 className="card-heading">Scan history</h2>
            <p>Recent SAST and DAST executions for this project.</p>
          </div>
          <div
            className="scan-history-filters"
            role="group"
            aria-label="Filter scans by status"
          >
            <button
              type="button"
              className={statusFilter === "ALL" ? "active" : ""}
              aria-pressed={statusFilter === "ALL"}
              onClick={() => setStatusFilter("ALL")}
            >
              All scans <span>{scans.length}</span>
            </button>
            <button
              type="button"
              className={statusFilter === "ACTIVE" ? "active" : ""}
              aria-pressed={statusFilter === "ACTIVE"}
              onClick={() => setStatusFilter("ACTIVE")}
            >
              Active <span>{statusCounts.active}</span>
            </button>
            <button
              type="button"
              className={
                statusFilter === "ATTENTION" ? "active attention" : "attention"
              }
              aria-pressed={statusFilter === "ATTENTION"}
              onClick={() => setStatusFilter("ATTENTION")}
            >
              Needs attention <span>{statusCounts.attention}</span>
            </button>
            <button
              type="button"
              className={statusFilter === "COMPLETED" ? "active" : ""}
              aria-pressed={statusFilter === "COMPLETED"}
              onClick={() => setStatusFilter("COMPLETED")}
            >
              Completed <span>{statusCounts.completed}</span>
            </button>
          </div>
        </div>
      )}
      <div className="tabletools">
        <input
          aria-label="Filter scans"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter scans…"
        />
        <span aria-live="polite" aria-atomic="true">
          {rows.length} of {scans.length} loaded
          {scans.length >= 100 ? " (latest 100 returned)" : ""}
        </span>
      </div>
      <p className={compact ? "field-hint" : "field-hint scan-history-hint"}>
        The server returns at most the latest 100 scans. Counts and filters
        apply to this loaded list, not an all-time total.
      </p>
      <div
        className="table-scroll"
        role="region"
        aria-label="Scan history results"
        // The labelled scroll region is focusable so keyboard users can scroll it.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        <table
          className={`scantable stacktable${compact ? " compact" : ""}`}
          aria-label="Scan history"
        >
          <thead>
            <tr>
              <th aria-sort={ariaSort("createdAt")}>
                <button className="sorthead" onClick={() => sort("createdAt")}>
                  Date &amp; time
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
                    <td data-label="Date & time">
                      {scanDateFormatter.format(new Date(s.createdAt))}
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
                      <div className="scan-status-cell">
                        <StatusBadge
                          status={s.status}
                          since={s.createdAt}
                          now={scanClockNow}
                        />
                        {!compact &&
                          (s.status === "INCOMPLETE" ||
                            s.status === "FAILED") && (
                            <button
                              type="button"
                              className="scan-details-link"
                              aria-label={`Details for ${
                                s.status === "INCOMPLETE"
                                  ? "incomplete"
                                  : "failed"
                              } ${target.label} scan`}
                              onClick={() => openDetail(s)}
                            >
                              Details
                            </button>
                          )}
                      </div>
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
          {onCancel && CANCELLABLE_STATUSES.has(selected.status) && (
            <button
              type="button"
              onClick={() => void cancel(selected)}
              disabled={Boolean(cancellingId)}
            >
              {cancellingId === selected.id ? "Cancelling…" : "Cancel scan"}
            </button>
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
