import { ScanHistory } from "../scans/ScanHistory";
import type { CSSProperties } from "react";
import type { Finding, Project, Scan } from "../../types/domain";

export function Dashboard({
  projects,
  scans,
  findings,
  onProject,
  onScan,
  onManage,
  onViewScan,
}: {
  projects: Project[];
  scans: Scan[];
  findings: Finding[];
  onProject: (id: string) => void;
  onScan: () => void;
  onManage: () => void;
  onViewScan: (scan: Scan) => void;
}) {
  const counts = (s: string) => findings.filter((f) => f.severity === s).length,
    total = findings.length;
  return (
    <>
      <section className="enterprisehero">
        <div>
          <span className="overline">SECUREHUB COMMAND CENTER</span>
          <h1>Turn security signals into confident action.</h1>
          <p>
            Unify scanning, trusted intelligence, and AI-assisted
            remediation—without losing human control.
          </p>
          <div className="herostatus">
            <span>● Platform healthy</span>
            <span>◆ {projects.length} protected workspace(s)</span>
            <span>✓ Human-governed AI</span>
          </div>
        </div>
        <img
          src="/securehub-security-hero.png"
          alt="3D shield protecting application code"
        />
      </section>
      <div className="pagehead">
        <div>
          <h1>Team dashboard</h1>
          <p>Overview of security health for all visible projects.</p>
        </div>
        <div className="team">
          <div className="teamlogo">♜</div>
          <span>
            My team<b>Local Engineering</b>
          </span>
          <button className="secondary" onClick={onManage}>
            Manage
          </button>
          <button className="primary" onClick={onScan}>
            Start a scan
          </button>
        </div>
      </div>
      <div className="kpis">
        <Kpi label="Total findings" value={total} tone="blue" />
        <Kpi label="Critical" value={counts("CRITICAL")} tone="red" />
        <Kpi
          label="High"
          value={counts("ERROR") + counts("HIGH")}
          tone="orange"
        />
        <Kpi
          label="Medium"
          value={counts("WARNING") + counts("MEDIUM")}
          tone="yellow"
        />
        <Kpi label="Low" value={counts("LOW") + counts("INFO")} tone="cyan" />
      </div>
      <div className="grid2">
        <section className="card severity">
          <h3>Findings by severity</h3>
          <div className="severitybody">
            <div
              className="donut"
              style={
                {
                  "--critical": Math.max(8, counts("CRITICAL") * 10),
                } as CSSProperties
              }
            >
              <b>{total}</b>
              <span>Findings</span>
            </div>
            <ul>
              <li>
                <i className="red" />
                Critical <b>{counts("CRITICAL")}</b>
              </li>
              <li>
                <i className="orange" />
                High <b>{counts("ERROR") + counts("HIGH")}</b>
              </li>
              <li>
                <i className="yellow" />
                Medium <b>{counts("WARNING") + counts("MEDIUM")}</b>
              </li>
              <li>
                <i className="cyan" />
                Low <b>{counts("LOW") + counts("INFO")}</b>
              </li>
            </ul>
          </div>
        </section>
        <section className="card">
          <div className="cardtitle">
            <h3>Recent scans</h3>
            <button onClick={onScan}>View all scans →</button>
          </div>
          <ScanHistory scans={scans.slice(0, 5)} onView={onViewScan} />
        </section>
      </div>
      <section className="card projects-card">
        <div className="cardtitle">
          <h3>Projects ({projects.length})</h3>
        </div>
        {projects.map((p) => (
          <button
            className="projectrow"
            key={p.id}
            onClick={() => onProject(p.id)}
          >
            <div className="projecticon">▣</div>
            <div>
              <b>{p.name}</b>
              <small>Application security workspace</small>
            </div>
            <span>
              Last scan
              <br />
              <b>
                {scans[0]
                  ? new Date(scans[0].createdAt).toLocaleDateString()
                  : "Not scanned"}
              </b>
            </span>
            <span>
              Findings
              <br />
              <b>{findings.length}</b>
            </span>
            <span className="healthy">● Active</span>
            <strong>›</strong>
          </button>
        ))}
      </section>
    </>
  );
}
export const Kpi = ({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | string;
  tone: string;
}) => (
  <section className="card kpi">
    <span>{label}</span>
    <div>
      <b>{value}</b>
      <i className={tone}>◇</i>
    </div>
    <small>{value ? "Requires review" : "No current records"}</small>
  </section>
);
