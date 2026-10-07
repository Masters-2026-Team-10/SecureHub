import { Kpi } from "../projects/DashboardPage";
import type { Finding, Project, Scan } from "../../types/domain";

export function Reports({
  project,
  findings,
  scans,
}: {
  project: Project;
  findings: Finding[];
  scans: Scan[];
}) {
  const download = () => {
    const report = {
      generatedAt: new Date().toISOString(),
      project,
      summary: { scans: scans.length, findings: findings.length },
      findings,
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
    );
    a.download = `securehub-${project.name.replace(/\W+/g, "-").toLowerCase()}-report.json`;
    a.click();
  };
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Security report</h1>
          <p>Review findings, request a retest, and export a scoped report.</p>
        </div>
      </div>
      <div className="reportgrid">
        <section className="card reportsummary">
          <span className="pill green">● Review complete</span>
          <h2>Finding {findings[0]?.ruleId || "summary"}</h2>
          <p>Report for {project.name}</p>
          <div className="kpis">
            <Kpi label="Scans" value={scans.length} tone="blue" />
            <Kpi label="Findings" value={findings.length} tone="orange" />
          </div>
          <h3>Report scope</h3>
          <table>
            <tbody>
              <tr>
                <th>Project</th>
                <td>{project.name}</td>
              </tr>
              <tr>
                <th>Sources</th>
                <td>Authorized project sources</td>
              </tr>
              <tr>
                <th>Evidence</th>
                <td>Normalized finding records</td>
              </tr>
              <tr>
                <th>Format</th>
                <td>JSON export with audit timestamp</td>
              </tr>
            </tbody>
          </table>
        </section>
        <aside className="card reportactions">
          <h3>Take action</h3>
          <button className="primary" onClick={download}>
            ⇩ Export JSON report
          </button>
          <button className="secondary">↻ Request retest</button>
          <hr />
          <h3>Next steps</h3>
          <p>Verify fixes with the same scanner and comparable coverage.</p>
        </aside>
      </div>
    </>
  );
}
