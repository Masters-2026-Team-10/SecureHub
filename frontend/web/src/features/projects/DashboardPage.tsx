import { ChevronRight, FolderKanban, History, Settings } from "lucide-react";
import { IconAction } from "../../components/IconAction";
import { ACTIVE_SCAN_STATUSES } from "../../types/domain";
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
  onFindings,
  onViewScan,
}: {
  projects: Project[];
  scans: Scan[];
  findings: Finding[];
  onProject: (id: string) => void;
  onProjects: () => void;
  onScan: () => void;
  onManage: () => void;
  onFindings: () => void;
  onViewScan: (scan: Scan) => void;
}) {
  const needsReview = findings.filter(
    (finding) => finding.reviewState === "NEEDS_REVIEW",
  );
  const highRisk = findings.filter((finding) =>
    ["CRITICAL", "HIGH", "ERROR"].includes(finding.severity),
  );
  const activeScans = scans.filter((scan) =>
    ACTIVE_SCAN_STATUSES.has(scan.status),
  );
  const failures = scans.filter((scan) => scan.status === "FAILED");
  return (
    <div className="dashboard-page">
      <div className="pagehead">
        <div>
          <h1>Dashboard</h1>
          <p>
            {needsReview.length
              ? `${needsReview.length} finding${needsReview.length === 1 ? "" : "s"} need a review decision.`
              : "No findings are waiting for a review decision."}
          </p>
        </div>
        <button className="primary" onClick={onScan}>
          Configure a scan
        </button>
      </div>
      <div className="kpis">
        <Kpi
          label="Needs review"
          value={needsReview.length}
          hint="Open the review queue"
          onClick={onFindings}
        />
        <Kpi
          label="Critical or high"
          value={highRisk.length}
          hint="Highest severity in this project"
          onClick={onFindings}
        />
        <Kpi
          label="Scans in progress"
          value={activeScans.length}
          hint="Queued or running"
          onClick={onScan}
        />
        <Kpi
          label="Failed scans"
          value={failures.length}
          hint="Read the failure reason"
          onClick={onScan}
        />
      </div>
      <div className="grid2">
        <section className="card">
          <div className="cardtitle">
            <div>
              <h2>Next actions</h2>
              <p>Start with the work that unblocks a scan or a review.</p>
            </div>
          </div>
          <div className="nextactions">
            {projects.length === 0 ? (
              <button className="actionrow" onClick={onProjects}>
                <FolderKanban size={18} />
                <span>
                  <b>Create a project</b>
                  <small>You need a workspace before you can scan.</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ) : (
              <>
                <button
                  className="actionrow"
                  onClick={() => onProject(projects[0].id)}
                >
                  <FolderKanban size={18} />
                  <span>
                    <b>Open {projects[0].name}</b>
                    <small>Review sources and current findings.</small>
                  </span>
                  <ChevronRight size={16} />
                </button>
                <button className="actionrow" onClick={onManage}>
                  <Settings size={18} />
                  <span>
                    <b>Manage workspace</b>
                    <small>Members and notifications.</small>
                  </span>
                  <ChevronRight size={16} />
                </button>
              </>
            )}
          </div>
        </section>
        <section className="card">
          <div className="cardtitle">
            <div>
              <h2>Recent scans</h2>
              <p>Status and age for the latest activity.</p>
            </div>
            <IconAction label="All scans" onClick={onScan}>
              <History size={18} />
            </IconAction>
          </div>
          <ScanHistory scans={scans.slice(0, 5)} onView={onViewScan} compact />
        </section>
      </div>
      <section className="card">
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
              <FolderKanban size={18} />
              <span>
                <b>{project.name}</b>
                <small>{project.role.toLowerCase()} access</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))
        ) : (
          <div className="empty">
            Your projects will appear here when you have access.
          </div>
        )}
      </section>
    </div>
  );
}

export const Kpi = ({
  label,
  value,
  hint,
  onClick,
}: {
  label: string;
  value: number | string;
  hint?: string;
  tone?: string;
  onClick?: () => void;
}) => {
  const body = (
    <>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
      <small>
        {hint ?? (value ? "Current records" : "No current records")}
      </small>
      {onClick && <ChevronRight className="kpi-arrow" size={16} />}
    </>
  );
  return onClick ? (
    <button type="button" className="card kpi" onClick={onClick}>
      {body}
    </button>
  ) : (
    <section className="card kpi">{body}</section>
  );
};
