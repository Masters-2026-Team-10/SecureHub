import { ScanHistory } from "../scans/ScanHistory";
import type { Finding, Project, Scan } from "../../types/domain";

export function Dashboard({
  projects,
  scans,
  findings,
  onProject,
  onProjects,
  onScan,
  onManage,
  onViewScan,
}: {
  projects: Project[];
  scans: Scan[];
  findings: Finding[];
  onProject: (id: string) => void;
  onProjects: () => void;
  onScan: () => void;
  onManage: () => void;
  onViewScan: (scan: Scan) => void;
}) {
  const needsReview = findings.filter(
    (finding) => finding.reviewState === "NEEDS_REVIEW",
  );
  const highRisk = findings.filter((finding) =>
    ["CRITICAL", "HIGH", "ERROR"].includes(finding.severity),
  );
  const activeScans = scans.filter((scan) =>
    ["QUEUED", "RUNNING"].includes(scan.status),
  );
  const failures = scans.filter((scan) => scan.status === "FAILED");
  return (
    <>
      <section className="enterprisehero">
        <div>
          <span className="overline">SECURITY WORKSPACE</span>
          <p className="hero-title">
            {needsReview.length
              ? `${needsReview.length} findings need a decision.`
              : "Your security work, in focus."}
          </p>
          <p>
            Review current risk, follow scan activity, and move the next
            security task forward.
          </p>
          <div className="herostatus" aria-label="Current workspace activity">
            <span>
              {projects.length} accessible{" "}
              {projects.length === 1 ? "project" : "projects"}
            </span>
            <span>
              {activeScans.length} active{" "}
              {activeScans.length === 1 ? "scan" : "scans"}
            </span>
            <span>
              {failures.length} failed{" "}
              {failures.length === 1 ? "scan" : "scans"}
            </span>
          </div>
        </div>
        <img src="/securehub-security-hero.png" alt="" />
      </section>
      <div className="pagehead">
        <div>
          <span className="overline dark">OVERVIEW</span>
          <h1>Team dashboard</h1>
          <p>
            Scan and finding counts for the active project; project list shows
            your accessible workspaces.
          </p>
        </div>
        <button className="primary" onClick={onScan}>
          Configure a scan →
        </button>
      </div>
      <div className="kpis">
        <Kpi label="Needs review" value={needsReview.length} tone="orange" />
        <Kpi label="Critical or high" value={highRisk.length} tone="red" />
        <Kpi label="Scans in progress" value={activeScans.length} tone="blue" />
        <Kpi label="Failed scans" value={failures.length} tone="red" />
      </div>
      <div className="grid2">
        <section className="card next-actions">
          <div className="cardtitle">
            <div>
              <h2>Next actions</h2>
              <p>Start with the work that can change your security posture.</p>
            </div>
          </div>
          {projects.length === 0 ? (
            <>
              <p>
                No projects are available yet. Create a project, register an
                approved source, then configure your first scan.
              </p>
              <button onClick={onProjects}>
                <b>Go to projects</b>
                <span>
                  Create a workspace <strong>→</strong>
                </span>
              </button>
            </>
          ) : (
            <>
              <button onClick={() => onProject(projects[0].id)}>
                <b>Open your project</b>
                <span>
                  Review sources and current risk <strong>→</strong>
                </span>
              </button>
              <button onClick={onScan}>
                <b>Configure a scan</b>
                <span>
                  Choose a repository or authorized website <strong>→</strong>
                </span>
              </button>
              <button onClick={onManage}>
                <b>Manage workspace</b>
                <span>
                  Review access and settings <strong>→</strong>
                </span>
              </button>
            </>
          )}
        </section>
        <section className="card">
          <div className="cardtitle">
            <div>
              <h2>Recent scans</h2>
              <p>Open an activity record for status and diagnostics.</p>
            </div>
            <button onClick={onScan}>All scans →</button>
          </div>
          <ScanHistory scans={scans.slice(0, 5)} onView={onViewScan} />
        </section>
      </div>
      <section className="card projects-card">
        <div className="cardtitle">
          <h2>Projects ({projects.length})</h2>
        </div>
        {projects.length ? (
          projects.map((project) => (
            <button
              className="projectrow"
              key={project.id}
              onClick={() => onProject(project.id)}
            >
              <div className="projecticon">▣</div>
              <div>
                <b>{project.name}</b>
                <small>{project.role.toLowerCase()} access</small>
              </div>
              <strong>Open workspace →</strong>
            </button>
          ))
        ) : (
          <div className="empty">
            Your projects will appear here when you have access.
          </div>
        )}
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
      <i className={tone} aria-hidden="true">
        ◇
      </i>
    </div>
    <small>{value ? "Current records" : "No current records"}</small>
  </section>
);
