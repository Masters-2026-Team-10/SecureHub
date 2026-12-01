import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FilterX } from "lucide-react";
import { useSearchParams } from "react-router";
import { FINDINGS_LIMIT } from "../../api/limits";
import { DetailDrawer } from "../../components/DetailDrawer";
import { ExportMenu } from "../../components/ExportMenu";
import { IconAction } from "../../components/IconAction";
import {
  SEVERITY_LABELS,
  SEVERITY_LEVELS,
  severityLevel,
} from "../../components/SeverityBadge";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { REVIEW_STATE_LABELS } from "../../lib/format";
import { FindingList } from "./FindingList";
import { FindingDetail } from "./FindingDetail";
import {
  downloadFindingExport,
  findingExportRow,
  type FindingAnalysis,
} from "./exportFindings";
import { findingScanType } from "./findingScope";
import type { ExportFormat } from "../../lib/exportReport";
import type {
  Finding,
  ProjectMember,
  ProjectRole,
  Scan,
} from "../../types/domain";
import type { apiRequest } from "../../api/client";

const LEVEL_RANK = [...SEVERITY_LEVELS, "unmapped"] as const;
// Stable default, so an omitted `scans` prop does not defeat the memoised filtering.
const NO_SCANS: Scan[] = [];
// Typing pause before the search is written to the URL. Every URL change
// re-renders the whole app shell, which is too slow to do on each keystroke.
const SEARCH_URL_DELAY_MS = 250;

function severityRank(severity: string) {
  const rank = LEVEL_RANK.indexOf(severityLevel(severity));
  return rank < 0 ? LEVEL_RANK.length : rank;
}

type SortKey = "severity" | "title" | "reviewState" | "assignee";

interface FindingsProps {
  projectId: string;
  findings: Finding[];
  scans?: Scan[];
  scan?: Scan | null;
  clearScan?: () => void;
  projectRole: ProjectRole;
  members?: ProjectMember[];
  findingsCapped?: boolean;
  api: typeof apiRequest;
  reload: () => Promise<unknown>;
}

export function Findings({
  projectId,
  findings,
  scans = NO_SCANS,
  scan = null,
  clearScan,
  projectRole,
  members = [],
  findingsCapped = false,
  api,
  reload,
}: FindingsProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const split = useMediaQuery("(min-width: 1280px)");
  const listRef = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState(0);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("json");
  const [exporting, setExporting] = useState(false);
  const filter = searchParams.get("state") || "ALL";
  const severityFilter = searchParams.get("sev") || "ALL";
  const typeFilter = searchParams.get("type") || "ALL";
  const localQuery = searchParams.get("q") || "";
  const findingSort = (searchParams.get("sort") as SortKey) || "severity";
  const selectedId = searchParams.get("finding");
  const replaceParams = useCallback(
    (mutate: (next: URLSearchParams) => void, replace = true) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          mutate(next);
          return next;
        },
        { replace },
      );
    },
    [setSearchParams],
  );
  // The search box paints each keystroke from local state, the list filters on
  // a deferred copy, and the URL (`q`, for links and history) is written once
  // typing pauses. Together this keeps typing fast with thousands of findings.
  const [queryInput, setQueryInput] = useState(localQuery);
  const lastWrittenQuery = useRef(localQuery);
  useEffect(() => {
    // Only a change made elsewhere (Reset filters, back/forward) moves the box.
    if (localQuery !== lastWrittenQuery.current) {
      lastWrittenQuery.current = localQuery;
      setQueryInput(localQuery);
    }
  }, [localQuery]);
  useEffect(() => {
    if (queryInput === lastWrittenQuery.current) return;
    const timer = window.setTimeout(() => {
      lastWrittenQuery.current = queryInput;
      replaceParams((next) => {
        if (queryInput) next.set("q", queryInput);
        else next.delete("q");
      });
    }, SEARCH_URL_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [queryInput, replaceParams]);
  const deferredQuery = useDeferredValue(queryInput);
  const scanFindings = useMemo(
    () =>
      scan
        ? findings.filter(
            (finding) => String(finding.scanId) === String(scan.id),
          )
        : findings,
    [findings, scan],
  );
  const searched = useMemo(() => {
    const query = deferredQuery.toLowerCase();
    return scanFindings.filter((finding) =>
      (
        finding.title +
        finding.ruleId +
        finding.location +
        (finding.assignee || "")
      )
        .toLowerCase()
        .includes(query),
    );
  }, [scanFindings, deferredQuery]);
  const filtered = useMemo(
    () =>
      searched
        .filter((finding) => filter === "ALL" || finding.reviewState === filter)
        .filter(
          (finding) =>
            severityFilter === "ALL" ||
            severityLevel(finding.severity) === severityFilter,
        )
        .filter((finding) => {
          if (typeFilter === "ALL") return true;
          return findingScanType(finding, scans) === typeFilter;
        })
        .sort((a, b) =>
          findingSort === "severity"
            ? severityRank(a.severity) - severityRank(b.severity)
            : String(a[findingSort] || "").localeCompare(
                String(b[findingSort] || ""),
              ),
        ),
    [searched, filter, severityFilter, typeFilter, findingSort, scans],
  );
  const selected = findings.find((finding) => finding.id === selectedId);
  const closeDetail = useCallback(() => {
    replaceParams((next) => next.delete("finding"), false);
  }, [replaceParams]);
  const openDetail = useCallback(
    (finding: Finding) => {
      replaceParams((next) => next.set("finding", finding.id), false);
    },
    [replaceParams],
  );
  useEffect(() => {
    const index = filtered.findIndex((finding) => finding.id === selectedId);
    if (index >= 0) setCursor(index);
  }, [filtered, selectedId]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      )
        return;
      if (event.key === "j" || event.key === "k") {
        event.preventDefault();
        setCursor((current) => {
          const next =
            event.key === "j"
              ? Math.min(filtered.length - 1, current + 1)
              : Math.max(0, current - 1);
          const button =
            listRef.current?.querySelectorAll<HTMLButtonElement>(".findingrow")[
              next
            ];
          button?.focus();
          return next;
        });
      }
      if (event.key === "Enter" && filtered[cursor]) {
        event.preventDefault();
        openDetail(filtered[cursor]);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [filtered, cursor, openDetail]);
  const exportFindings = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const analyses = await Promise.all(
        filtered.map((finding) =>
          api<FindingAnalysis[]>(
            `/v1/projects/${projectId}/analyses?finding_id=${encodeURIComponent(finding.id)}`,
          )
            .then(
              (items) =>
                items.find((item) => item.status === "COMPLETED") || null,
            )
            .catch(() => null),
        ),
      );
      const rows = filtered.map((finding, index) =>
        findingExportRow(
          finding,
          scans.find((item) => String(item.id) === String(finding.scanId)),
          analyses[index],
        ),
      );
      const exportedAt = new Date().toISOString();
      downloadFindingExport(
        exportFormat,
        `securehub-findings-${exportedAt.slice(0, 10)}`,
        {
          title: "SecureHub filtered findings",
          exportedAt,
          scope: {
            projectId,
            scanId: scan?.id || null,
            reviewState: filter,
            scanType: typeFilter,
            severity: severityFilter,
            query: deferredQuery,
            count: rows.length,
            includes: [
              "table row",
              "scanner details",
              "evidence",
              "stored AI advisory",
            ],
          },
          rows,
        },
      );
    } finally {
      setExporting(false);
    }
  };
  const getActiveFilters = () => [
    typeFilter !== "ALL" && `Type: ${typeFilter}`,
    severityFilter !== "ALL" &&
      `Severity: ${SEVERITY_LABELS[severityFilter as keyof typeof SEVERITY_LABELS] || severityFilter}`,
    filter !== "ALL" &&
      `State: ${REVIEW_STATE_LABELS[filter as keyof typeof REVIEW_STATE_LABELS]}`,
    deferredQuery && `Search: ${deferredQuery}`,
  ].filter(Boolean) as string[];

  const getEmpty = () =>
    !scanFindings.length
      ? scan
        ? "This scan produced no normalized findings."
        : "No findings for this project yet. Run a scan to populate the queue."
      : "No findings match the current filters.";

  const renderDetail = () =>
    selected ? (
      <FindingDetail
        projectId={projectId}
        finding={selected}
        role={projectRole}
        members={members}
        api={api}
        reload={reload}
      />
    ) : (
      <div className="findings-placeholder">
        <b>Select a finding</b>
        <p>Open a row to inspect scanner evidence and review state.</p>
      </div>
    );
  const renderScanAlert = () =>
    scan ? (
      <div
        className={"alert " + (scan.status === "FAILED" ? "danger" : "info")}
      >
        <b>
          {scan.targetType} scan · {scan.findingCount || 0} finding(s)
        </b>
        <p>
          {scan.failureReason ||
            (scan.status === "FAILED"
              ? "No diagnostic was recorded for this older failed scan. Start a new scan to capture the failure reason."
              : scan.findingCount
                ? "Select a finding below to inspect the scanner evidence."
                : "The scanner completed without producing normalized findings.")}
        </p>
        {clearScan && (
          <button className="secondary" onClick={clearScan}>
            Show all project findings
          </button>
        )}
      </div>
    ) : null;

  const renderDetailDrawer = () =>
    !split && selected ? (
      <DetailDrawer title={`Finding ${selected.title}`} onClose={closeDetail}>
        {renderDetail()}
      </DetailDrawer>
    ) : null;

  return (
    <div className="findings-page">
      <div className="pagehead">
        <div>
          <h1>Findings</h1>
          <p>
            Review normalized scanner evidence and decide what to fix. Export
            downloads the filtered table plus scanner details, evidence, and any
            stored AI advisory.
          </p>
        </div>
        <ExportMenu
          format={exportFormat}
          exporting={exporting}
          onFormat={setExportFormat}
          onExport={() => void exportFindings()}
        />
      </div>
      {renderScanAlert()}
      {findingsCapped && (
        <p className="capnotice">
          Showing the first {FINDINGS_LIMIT} findings returned by the API.
          Narrow filters or open a specific scan to review the rest.
        </p>
      )}
      <div className="findings-toolbar findings-filters">
        <input
          aria-label="Search findings"
          value={queryInput}
          onChange={(event) => setQueryInput(event.target.value)}
          placeholder="Search title, rule, location…"
        />
        <label>
          Scan type
          <select
            aria-label="Scan type"
            value={typeFilter}
            onChange={(event) =>
              replaceParams((next) => {
                if (event.target.value === "ALL") next.delete("type");
                else next.set("type", event.target.value);
              })
            }
          >
            <option value="ALL">All types</option>
            <option value="SAST">SAST</option>
            <option value="DAST">DAST</option>
            <option value="OTHER">Other / unknown</option>
          </select>
        </label>
        <label>
          Severity
          <select
            aria-label="Severity"
            value={severityFilter}
            onChange={(event) =>
              replaceParams((next) => {
                if (event.target.value === "ALL") next.delete("sev");
                else next.set("sev", event.target.value);
              })
            }
          >
            <option value="ALL">All severities</option>
            {SEVERITY_LEVELS.filter((level) => level !== "unmapped").map(
              (level) => (
                <option key={level} value={level}>
                  {SEVERITY_LABELS[level]}
                </option>
              ),
            )}
            <option value="unmapped">Unmapped</option>
          </select>
        </label>
        <label>
          Review state
          <select
            aria-label="Review state"
            value={filter}
            onChange={(event) =>
              replaceParams((next) => {
                if (event.target.value === "ALL") next.delete("state");
                else next.set("state", event.target.value);
              })
            }
          >
            <option value="ALL">All states</option>
            {Object.entries(REVIEW_STATE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sort
          <select
            aria-label="Sort findings"
            value={findingSort}
            onChange={(event) =>
              replaceParams((next) => {
                const value = event.target.value;
                if (value === "severity") next.delete("sort");
                else next.set("sort", value);
              })
            }
          >
            <option value="severity">Severity</option>
            <option value="title">Title</option>
            <option value="reviewState">Review state</option>
            <option value="assignee">Assignee</option>
          </select>
        </label>
        <span className="count">
          {filtered.length} of {scanFindings.length} loaded
          {getActiveFilters().length ? ` · ${getActiveFilters().join(" × ")}` : ""}
        </span>
        {Boolean(getActiveFilters().length) && (
          <IconAction
            label="Reset filters"
            onClick={() => {
              setQueryInput("");
              lastWrittenQuery.current = "";
              replaceParams((next) => {
                next.delete("state");
                next.delete("sev");
                next.delete("type");
                next.delete("q");
              });
            }}
          >
            <FilterX size={18} />
          </IconAction>
        )}
      </div>
      <p className="field-hint">
        Filters apply to the loaded findings (at most {FINDINGS_LIMIT} per
        request). Scan type uses the matching scan when it is in the latest 100
        history rows, otherwise Semgrep maps to SAST and ZAP to DAST. Other
        scanners stay unclassified.
      </p>
      <p className="sr-only">
        Optional shortcuts: j and k move the list, Enter opens, Escape closes.
      </p>
      <div className="findings-split" ref={listRef}>
        <div className="findings-list">
          <FindingList
            findings={filtered}
            selectedId={selected?.id}
            empty={getEmpty()}
            onSelect={openDetail}
          />
        </div>
        {split && <aside className="findings-detail">{renderDetail()}</aside>}
      </div>
      {renderDetailDrawer()}
    </div>
  );
}
