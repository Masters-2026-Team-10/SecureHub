import {
  useEffect,
  useRef,
  type Dispatch,
  type Ref,
  type SetStateAction,
} from "react";
import { useLocation, useNavigate } from "react-router";
import type { apiRequest } from "../../api/client";
import type {
  Finding,
  InsightMetrics,
  Project,
  ProjectDashboard,
  ProjectMembers,
  Repository,
  Scan,
} from "../../types/domain";
import type { ScanProfile, ScanTypeDefinition } from "../scans/scan.types";
import { Kpi } from "./DashboardPage";
import { ProjectScans } from "../scans/ScansPage";
import { ScanHistory } from "../scans/ScanHistory";
import { isActiveScan } from "../scans/scanStatus";
import { Findings } from "../findings/FindingsPage";

interface WorkspaceProps {
  projectId: string;
  project: Project;
  tab: string;
  setTab: (tab: string) => void;
  dashboard: ProjectDashboard;
  repos: Repository[];
  scans: Scan[];
  scanProfiles: ScanProfile[];
  scanTypes: ScanTypeDefinition[];
  findings: Finding[];
  members: ProjectMembers;
  selectedScan: Scan | null;
  setSelectedScan: Dispatch<SetStateAction<Scan | null>>;
  onViewScan: (scan: Scan) => void;
  findingsCapped?: boolean;
  insights?: InsightMetrics;
  api: typeof apiRequest;
  reload: () => Promise<unknown>;
  reloadProfiles?: () => Promise<ScanProfile[]>;
  onProfileUpdated?: (profile: ScanProfile) => void;
}

export function ProjectWorkspace({
  projectId,
  project,
  tab,
  setTab,
  dashboard,
  repos,
  scans,
  scanProfiles,
  scanTypes,
  findings,
  members,
  selectedScan,
  setSelectedScan,
  onViewScan,
  findingsCapped = false,
  insights = {},
  api,
  reload,
  reloadProfiles,
  onProfileUpdated,
}: WorkspaceProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const state = location.state as { created?: boolean } | null;
    if (!state?.created) return;
    headingRef.current?.focus();
    navigate(location.pathname + location.search, { replace: true, state: {} });
  }, [location.pathname, location.search, location.state, navigate]);
  return (
    <>
      {tab === "Overview" && (
        <ProjectOverview
          project={project}
          headingRef={headingRef}
          dashboard={dashboard}
          repos={repos}
          scans={scans}
          findings={findings}
          members={members}
          insights={insights}
          onConfigureScan={() => setTab("Scans")}
          onViewFindings={() => setTab("Findings")}
          onViewScans={() => setTab("Scans")}
        />
      )}
      {tab === "Scans" && (
        <>
          <ProjectScans
            projectId={projectId}
            repos={repos}
            profiles={scanProfiles}
            scanTypes={scanTypes}
            role={project.role}
            reload={reload}
            reloadProfiles={reloadProfiles}
            onProfileUpdated={onProfileUpdated}
          />
          <section className="card" id="scan-history">
            <div className="cardtitle">
              <div>
                <h2 className="card-heading">Scan history</h2>
                <p>Recent SAST and DAST executions for this project.</p>
              </div>
            </div>
            <ScanHistory
              scans={scans}
              repositories={repos}
              onView={onViewScan}
            />
          </section>
        </>
      )}
      {tab === "Findings" && (
        <Findings
          projectId={projectId}
          findings={findings}
          scans={scans}
          scan={selectedScan}
          clearScan={() => {
            setSelectedScan(null);
            setTab("Findings");
          }}
          projectRole={project.role}
          members={members.members}
          findingsCapped={findingsCapped}
          api={api}
          reload={reload}
        />
      )}
    </>
  );
}

function ProjectOverview({
  project,
  headingRef,
  dashboard,
  repos,
  scans,
  findings,
  members,
  insights,
  onConfigureScan,
  onViewFindings,
  onViewScans,
}: {
  project: Project;
  headingRef: Ref<HTMLHeadingElement>;
  dashboard: ProjectDashboard;
  repos: Repository[];
  scans: Scan[];
  findings: Finding[];
  members: ProjectMembers;
  insights: InsightMetrics;
  onConfigureScan: () => void;
  onViewFindings: () => void;
  onViewScans: () => void;
}) {
  const needsReview = findings.filter(
    (finding) => finding.reviewState === "NEEDS_REVIEW",
  ).length;
  const highRisk = findings.filter((finding) =>
    ["CRITICAL", "HIGH", "ERROR"].includes(finding.severity),
  ).length;
  const activeScans = scans.filter((scan) => isActiveScan(scan.status)).length;
  const failures = scans.filter((scan) => scan.status === "FAILED").length;
  return (
    <>
      <div className="pagehead">
        <div>
          <h1 ref={headingRef} tabIndex={-1}>
            {project.name}
          </h1>
          <p>Summary and recent scan activity.</p>
        </div>
        <button className="primary" type="button" onClick={onConfigureScan}>
          Configure a scan
        </button>
      </div>
      <div className="kpis">
        <Kpi
          label="Needs review"
          value={needsReview}
          hint="Open the review queue"
          onClick={onViewFindings}
        />
        <Kpi
          label="Critical or high"
          value={highRisk}
          hint="Highest severity in this project"
          onClick={onViewFindings}
        />
        <Kpi
          label="Scans in progress"
          value={activeScans}
          hint="Still in progress"
          onClick={onViewScans}
        />
        <Kpi
          label="Failed scans"
          value={failures}
          hint="Read the failure reason"
          onClick={onViewScans}
        />
      </div>
      <div className="kpis">
        <Kpi
          label="Repositories"
          value={repos.length}
          hint="Connected GitHub repositories"
        />
        <Kpi
          label="Recorded scans"
          value={scans.length}
          hint="Latest 100 returned"
        />
        <Kpi
          label="Loaded findings"
          value={findings.length}
          hint="Current findings page"
        />
        <Kpi
          label="Members"
          value={members.members?.length || 0}
          hint="People with project access"
        />
      </div>
      <section className="card">
        <h2 className="card-heading">Coverage limitations</h2>
        <ul className="coveragelist">
          {dashboard.limitations?.map((item) => (
            <li key={item}>{item}</li>
          ))}
          <li>Public GitHub SAST and authorized fixture DAST only.</li>
        </ul>
      </section>
      <div className="grid2">
        <section className="card">
          <h2 className="card-heading">Attention required</h2>
          {highRisk ? (
            <div className="alert warn">
              {highRisk} high-priority finding(s) need validation and ownership.
            </div>
          ) : (
            <div className="alert success">
              No high-priority findings are currently recorded.
            </div>
          )}
          {failures > 0 && (
            <div className="alert danger">
              {failures} scan(s) failed. Review their diagnostic details before
              rerunning.
            </div>
          )}
        </section>
        <section className="card">
          <h2 className="card-heading">Recommended next actions</h2>
          <ol>
            <li>Review unassigned and high-severity findings.</li>
            <li>Validate AI assessments against scanner evidence.</li>
            <li>Rerun scans after fixes using the same source and scope.</li>
          </ol>
        </section>
      </div>
      <div className="grid2">
        <section className="card">
          <h2 className="card-heading">Recurring rules</h2>
          {(insights.recurring || []).map((item) => (
            <div className="policyline" key={item.ruleId}>
              <span>
                {item.title}
                <small className="cellsub">{item.ruleId}</small>
              </span>
              <b>{item.scanCount} scans</b>
            </div>
          ))}
          {!(insights.recurring || []).length && (
            <div className="empty">No recurring rules detected.</div>
          )}
        </section>
        <section className="card">
          <h2 className="card-heading">Risk by source</h2>
          {(insights.sourceRisk || []).map((item) => (
            <div className="policyline" key={item.source}>
              <span>{item.source}</span>
              <b>
                {item.highPriority} high · {item.findings} total
              </b>
            </div>
          ))}
          {!(insights.sourceRisk || []).length && (
            <div className="empty">No source-risk rows in this snapshot.</div>
          )}
        </section>
      </div>
    </>
  );
}
