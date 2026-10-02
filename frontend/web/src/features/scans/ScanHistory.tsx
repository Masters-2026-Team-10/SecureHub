import { useState } from "react";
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
    [descending, setDescending] = useState(true);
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
              <button className="sorthead" onClick={() => sort("findingCount")}>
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
                <td className="clip">{s.target}</td>
                <td>{s.targetType}</td>
                <td>
                  <StatusBadge status={s.status} />
                </td>
                <td>
                  <button
                    className="linkbutton"
                    disabled={
                      !["SUCCEEDED", "INCOMPLETE", "FAILED"].includes(s.status)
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
    </>
  );
}
