import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { useLocation, useNavigate } from "react-router";
import type { apiRequest } from "../../api/client";
import { scansApi } from "../../api/endpoints/scans";
import { useToast } from "../../components/Toaster";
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
import { ProjectOverview } from "./ProjectOverview";
import { ProjectScans } from "../scans/ScansPage";
import { ScanHistory } from "../scans/ScanHistory";
import { Findings } from "../findings/FindingsPage";

interface WorkspaceProps {
  projectId: string;
  project: Project;
  tab: string;
  scanClockNow?: number;
  setTab: (tab: string) => void;
  repos: Repository[];
  scans: Scan[];
  scanProfiles: ScanProfile[];
  scanTypes: ScanTypeDefinition[];
  findings: Finding[];
  members: ProjectMembers;
  dashboard: ProjectDashboard;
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
  scanClockNow,
  setTab,
  repos,
  scans,
  scanProfiles,
  scanTypes,
  findings,
  members,
  dashboard,
  selectedScan,
  setSelectedScan,
  onViewScan,
  findingsCapped = false,
  insights = {
    total: 0,
    needsReview: 0,
    highPriority: 0,
    reopened: 0,
    meanTimeToRemediateHours: null,
    recurring: [],
    sourceRisk: [],
    priorityFindings: [],
  },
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
  const notify = useToast();
  const cancelScan = async (scan: Scan) => {
    try {
      const { status } = await scansApi.cancel(projectId, scan.id);
      notify(
        status === "CANCELLED"
          ? "Scan cancelled."
          : status === "CANCELLATION_REQUESTED"
            ? "Cancellation requested. The scanner stops shortly."
            : "This scan already finished, so it was not cancelled.",
        "info",
      );
      await reload();
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not cancel the scan.",
        "danger",
      );
    }
  };
  return (
    <>
      {tab === "Overview" && (
        <ProjectOverview
          project={project}
          headingRef={headingRef}
          repos={repos}
          scans={scans}
          members={members}
          insights={insights}
          dashboard={dashboard}
          onConfigureScan={() => setTab("Scans")}
          onViewFindings={() => setTab("Findings")}
          onViewScans={() => setTab("Scans")}
          onViewScan={onViewScan}
        />
      )}
      {tab === "Scans" && (
        <>
          <div className="pagehead scan-pagehead">
            <div>
              <h1>Scans</h1>
              <p>Manage scan configurations and review recent runs.</p>
            </div>
          </div>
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
          <section className="card scan-history-card" id="scan-history">
            <ScanHistory
              scans={scans}
              scanClockNow={scanClockNow}
              repositories={repos}
              onView={onViewScan}
              onCancel={project.role === "VIEWER" ? undefined : cancelScan}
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
