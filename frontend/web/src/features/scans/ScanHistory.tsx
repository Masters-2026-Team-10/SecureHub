import { useCallback, useState } from "react";
import { useSearchParams } from "react-router";
import { DetailDrawer } from "../../components/DetailDrawer";
import { StatusBadge } from "../../components/StatusBadge";
import type { Scan } from "../../types/domain";

export function ScanHistory({
  scans,
  onView,
}: {
  scans: Scan[];
  onView?: (scan: Scan) => void;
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
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter scans…"
        />
        <span>{rows.length} result(s)</span>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>
                <button className="sorthead" onClick={() => sort("createdAt")}>
                  Date ↕
                </button>
              </th>
              <th>
                <button className="sorthead" onClick={() => sort("target")}>
                  Target ↕
                </button>
              </th>
              <th>
                <button className="sorthead" onClick={() => sort("targetType")}>
                  Type ↕
                </button>
              </th>
              <th>
                <button className="sorthead" onClick={() => sort("status")}>
                  Status ↕
                </button>
              </th>
              <th>
                <button
                  className="sorthead"
                  onClick={() => sort("findingCount")}
                >
                  Findings ↕
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((s) => (
                <tr key={s.id}>
                  <td>{new Date(s.createdAt).toLocaleString()}</td>
                  <td className="clip">
                    <button
                      className="linkbutton"
                      onClick={() => openDetail(s)}
                      aria-label={`Inspect scan ${s.target}`}
                    >
                      {s.target}
                    </button>
                  </td>
                  <td>{s.targetType}</td>
                  <td>
                    <StatusBadge status={s.status} />
                  </td>
                  <td>
                    <button
                      className="linkbutton"
                      disabled={
                        !["SUCCEEDED", "INCOMPLETE", "FAILED"].includes(
                          s.status,
                        )
                      }
                      onClick={() => onView?.(s)}
                    >
                      {["SUCCEEDED", "INCOMPLETE", "FAILED"].includes(s.status)
                        ? `View results (${s.findingCount || 0}) →`
                        : "Waiting…"}
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5}>No scans have been requested.</td>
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
            <dd>{selected.findingCount || 0}</dd>
          </dl>
          {selected.failureReason && (
            <div className="alert danger">
              <b>Scan failed</b>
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
          {["SUCCEEDED", "INCOMPLETE", "FAILED"].includes(selected.status) &&
            onView && (
              <button
                className="primary"
                onClick={() => {
                  closeDetail();
                  onView(selected);
                }}
              >
                Open scan results →
              </button>
            )}
        </DetailDrawer>
      )}
    </>
  );
}
