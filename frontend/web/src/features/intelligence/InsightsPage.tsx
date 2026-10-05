import { useState } from "react";
import { Tabs } from "../../components/Tabs";
import { Kpi } from "../projects/DashboardPage";
import type { Finding, Scan } from "../../types/domain";

export interface InsightMetrics {
  needsReview?: number;
  highPriority?: number;
  reopened?: number;
  meanTimeToRemediateHours?: number;
  recurring?: { ruleId: string; title: string; scanCount: number }[];
  sourceRisk?: { source: string; highPriority: number; findings: number }[];
}

export function Insights({
  scans,
  findings,
  metrics,
}: {
  scans: Scan[];
  findings: Finding[];
  metrics: InsightMetrics;
}) {
  const [tab, setTab] = useState("Overview");
  const open = findings.filter((f) => f.reviewState === "NEEDS_REVIEW").length;
  const severe = findings.filter((f) =>
    ["CRITICAL", "HIGH", "ERROR"].includes(f.severity),
  ).length;
  const failed = scans.filter((s) => s.status === "FAILED").length;
  const completed = scans.filter((s) => s.status === "SUCCEEDED").length;
  const priority = [...findings]
    .sort(
      (a, b) =>
        [
          "CRITICAL",
          "ERROR",
          "HIGH",
          "WARNING",
          "MEDIUM",
          "LOW",
          "INFO",
        ].indexOf(a.severity) -
        [
          "CRITICAL",
          "ERROR",
          "HIGH",
          "WARNING",
          "MEDIUM",
          "LOW",
          "INFO",
        ].indexOf(b.severity),
    )
    .slice(0, 6);
  return (
    <>
      <div className="pagehead">
        <div>
          <span className="overline dark">SECURITY INTELLIGENCE</span>
          <h1>Security insights</h1>
          <p>
            Prioritized intelligence derived from the active project and its
            scan history.
          </p>
        </div>
      </div>
      <Tabs
        label="Security insight views"
        tabs={["Overview", "Priorities", "Trends"]}
        active={tab}
        onChange={setTab}
      />
      {tab === "Overview" && (
        <>
          <div className="kpis">
            <Kpi
              label="Open review"
              value={metrics.needsReview ?? open}
              tone="orange"
            />
            <Kpi
              label="High priority"
              value={metrics.highPriority ?? severe}
              tone="orange"
            />
            <Kpi label="Reopened" value={metrics.reopened ?? 0} tone="blue" />
            <Kpi
              label="Mean time to remediate"
              value={`${metrics.meanTimeToRemediateHours ?? 0}h`}
              tone="cyan"
            />
          </div>
          <div className="grid2">
            <section className="card">
              <h3>Attention required</h3>
              {severe ? (
                <div className="alert warn">
                  {severe} high-priority finding(s) need validation and
                  ownership.
                </div>
              ) : (
                <div className="alert success">
                  No high-priority findings are currently recorded.
                </div>
              )}
              {failed > 0 && (
                <div className="alert danger">
                  {failed} scan(s) failed. Review their diagnostic details
                  before rerunning.
                </div>
              )}
            </section>
            <section className="card">
              <h3>Recommended next actions</h3>
              <ol>
                <li>Review unassigned and high-severity findings.</li>
                <li>Validate AI assessments against scanner evidence.</li>
                <li>
                  Rerun scans after fixes using the same source and scope.
                </li>
              </ol>
            </section>
          </div>
        </>
      )}
      {tab === "Priorities" && (
        <div className="grid2">
          <section className="card">
            <h3>Risk-prioritized work queue</h3>
            {priority.map((f, i) => (
              <div className="insightrow" key={f.id}>
                <b>{i + 1}</b>
                <span>
                  <strong>{f.title}</strong>
                  <small>
                    {f.severity} · {f.reviewState.replaceAll("_", " ")} ·{" "}
                    {f.location || "No location"}
                  </small>
                </span>
                <em className="pill amber">Review</em>
              </div>
            ))}
            {!priority.length && (
              <div className="empty">No findings to prioritize.</div>
            )}
          </section>
          <section className="card">
            <h3>Recurrence detection</h3>
            {(metrics.recurring || []).map((r) => (
              <div className="policyline" key={r.ruleId}>
                <span>
                  {r.title}
                  <small className="cellsub">{r.ruleId}</small>
                </span>
                <b>{r.scanCount} scans</b>
              </div>
            ))}
            {!(metrics.recurring || []).length && (
              <div className="empty">No recurring rules detected.</div>
            )}
            <h3>Risk by source</h3>
            {(metrics.sourceRisk || []).map((r) => (
              <div className="policyline" key={r.source}>
                <span>{r.source}</span>
                <b>
                  {r.highPriority} high · {r.findings} total
                </b>
              </div>
            ))}
          </section>
        </div>
      )}
      {tab === "Trends" && (
        <section className="card">
          <div className="cardtitle">
            <div>
              <h3>Recent scan activity</h3>
              <p>Latest ten runs, ordered oldest to newest.</p>
            </div>
            <span className="pill blue">{completed} successful</span>
          </div>
          <div className="trendbars">
            {[...scans]
              .slice(0, 10)
              .reverse()
              .map((s, i) => (
                <div key={s.id} title={`${s.targetType} ${s.status}`}>
                  <i
                    style={{
                      height: `${24 + Math.min(80, (s.findingCount || 0) * 12)}px`,
                    }}
                    className={s.status.toLowerCase()}
                  />
                  <small>{i + 1}</small>
                </div>
              ))}
          </div>
        </section>
      )}
    </>
  );
}
