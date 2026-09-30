import { useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "./api/client";
import { projectsApi } from "./api/endpoints/projects";
import { scansApi } from "./api/endpoints/scans";
import { findingsApi } from "./api/endpoints/findings";
import { notificationsApi } from "./api/endpoints/notifications";
import { LoginPage } from "./auth/LoginPage";
import { useAuth } from "./auth/useAuth";
import { ErrorAlert } from "./components/ErrorAlert";
import { LoadingState } from "./components/LoadingState";
import { usePolling } from "./hooks/usePolling";
import { AllScans } from "./features/scans/ScansPage";
import { useScans } from "./features/scans/useScans";
import { Dashboard } from "./features/projects/DashboardPage";
import { ProjectsPage } from "./features/projects/ProjectsPage";
import { ProjectWorkspace } from "./features/projects/ProjectWorkspace";
import { Findings } from "./features/findings/FindingsPage";
import { Policies } from "./features/settings/PoliciesPage";
import { IntegrationPage } from "./features/settings/IntegrationsPage";
import { Insights } from "./features/intelligence/InsightsPage";
import { KnowledgeBase } from "./features/intelligence/KnowledgeBasePage";
import { AIChat } from "./features/ai/AIAssistantPage";
import { Guardrails } from "./features/ai/GuardrailsPage";
import { Reports } from "./features/settings/ReportsPage";
import { Settings } from "./features/settings/SettingsPage";
import { AppShell } from "./layout/AppShell";
import { Sidebar } from "./layout/Sidebar";
import { TopBar } from "./layout/TopBar";
const DEMO = "00000000-0000-0000-0000-000000000001";
export default function App() {
  const { email: user, ready: sessionReady, acceptLogin, signOut } = useAuth();
  const [projectId, setProjectId] = useState(localStorage.project || DEMO),
    [page, setPage] = useState("Dashboard"),
    [projectTab, setProjectTab] = useState("Overview"),
    [selectedScan, setSelectedScan] = useState<any>(null),
    [projects, setProjects] = useState<any[]>([]),
    [dashboard, setDashboard] = useState<any>({}),
    [scans, setScans] = useState<any[]>([]),
    [scanProfiles, setScanProfiles] = useState<any[]>([]),
    [scanTypes, setScanTypes] = useState<any[]>([]),
    [findings, setFindings] = useState<any[]>([]),
    [repos, setRepos] = useState<any[]>([]),
    [documents, setDocuments] = useState<any[]>([]),
    [globalDocuments, setGlobalDocuments] = useState<any>({
      canManage: false,
      documents: [],
    }),
    [members, setMembers] = useState<any>({ members: [], invitations: [] }),
    [integrations, setIntegrations] = useState<any[]>([]),
    [notifications, setNotifications] = useState<any>({
      preferences: {},
      notifications: [],
    }),
    [telegram, setTelegram] = useState<any>({
      configured: false,
      connected: false,
    }),
    [aiSettings, setAiSettings] = useState<any>({ providers: [] }),
    [aiGuardrails, setAiGuardrails] = useState<any>({}),
    [insightsData, setInsightsData] = useState<any>({}),
    [governanceData, setGovernanceData] = useState<any>({ auditLogs: [] }),
    [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [searchOpen, setSearchOpen] = useState(false),
    [notificationsOpen, setNotificationsOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const api = apiRequest<any>;
  const activeProjectId = useRef(projectId);
  activeProjectId.current = projectId;
  const loadProjects = () => projectsApi.list().then(setProjects).catch((problem: Error) => setError(problem.message));
  const loadProject = (signal?: AbortSignal) => {
    const requestedProject = projectId;
    const get = (path: string) => api(path, { signal });
    return Promise.all([
      get(`/v1/projects/${requestedProject}/dashboard`),
      scansApi.list(requestedProject, signal),
      findingsApi.list(requestedProject, signal),
      get(`/v1/projects/${requestedProject}/repositories`),
      get(`/v1/projects/${requestedProject}/security-documents`),
      get("/v1/security-documents"),
      get(`/v1/projects/${requestedProject}/members`),
      get(`/v1/projects/${requestedProject}/integrations`),
      notificationsApi.list(requestedProject, signal),
      get(`/v1/projects/${requestedProject}/telegram`),
      get(`/v1/projects/${requestedProject}/ai-settings`),
      get(`/v1/projects/${requestedProject}/ai-guardrails`),
      get(`/v1/projects/${requestedProject}/scan-profiles`),
      get(`/v1/projects/${requestedProject}/insights`),
      get(`/v1/projects/${requestedProject}/governance`),
      get(`/v1/projects/${requestedProject}/scan-types`),
    ]).then(([d, s, f, r, docs, globalDocs, m, i, n, tg, ai, guardrails, profiles, insight, governance, types]) => {
      if (signal?.aborted || activeProjectId.current !== requestedProject) return;
      setDashboard(d); setScans(s); setFindings(f); setRepos(r);
      setDocuments(docs); setGlobalDocuments(globalDocs); setMembers(m);
      setIntegrations(i); setNotifications(n); setTelegram(tg);
      setAiSettings(ai); setAiGuardrails(guardrails); setScanProfiles(profiles);
      setInsightsData(insight); setGovernanceData(governance); setScanTypes(types);
      setLastSyncedAt(new Date()); setError("");
    }).catch((problem: Error) => {
      if (!signal?.aborted && activeProjectId.current === requestedProject) setError(problem.message);
    });
  };
  const loadLiveProject = (signal?: AbortSignal) => {
    const requestedProject = projectId;
    return Promise.all([
      findingsApi.list(requestedProject, signal),
      notificationsApi.list(requestedProject, signal),
      api(`/v1/projects/${requestedProject}/dashboard`, { signal }),
    ]).then(([nextFindings, nextNotifications, nextDashboard]) => {
      if (signal?.aborted || activeProjectId.current !== requestedProject) return;
      setFindings(nextFindings); setNotifications(nextNotifications);
      setDashboard(nextDashboard);
      setLastSyncedAt(new Date()); setError("");
    }).catch((problem: Error) => {
      if (!signal?.aborted && activeProjectId.current === requestedProject) setError(problem.message);
    });
  };
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    void loadProjects();
    void loadProject(controller.signal);
    return () => controller.abort();
  }, [user, projectId]);
  const hasActiveScan = scans.some((scan: any) => ["QUEUED", "RUNNING"].includes(scan.status));
  useScans(projectId, Boolean(user), hasActiveScan, (nextScans) => {
    if (activeProjectId.current !== projectId) return;
    setScans(nextScans);
    setSelectedScan((current: any) => current
      ? nextScans.find((scan) => scan.id === current.id) || current
      : null);
    setLastSyncedAt(new Date());
  }, (problem) => setError(problem.message));
  usePolling(loadLiveProject, hasActiveScan ? 1500 : 5000, Boolean(user), projectId);
  const project = projects.find((p) => String(p.id) === String(projectId)) || {
    name: "SecureHub Demo",
    role: dashboard.role,
  };
  const chooseProject = (id: string) => {
    localStorage.project = id;
    activeProjectId.current = id;
    setDashboard({}); setScans([]); setScanProfiles([]); setScanTypes([]);
    setFindings([]); setRepos([]); setDocuments([]);
    setMembers({ members: [], invitations: [] });
    setNotifications({ preferences: {}, notifications: [] });
    setLastSyncedAt(null); setError("");
    setProjectId(id);
    setPage("Project");
    setProjectTab("Overview");
    setSelectedScan(null);
  };
  const refresh = () => {
    loadProjects();
    loadProject();
  };
  const searchResults = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (query.length < 2) return [];
    const projectResults = projects
      .filter((item: any) => item.name.toLowerCase().includes(query))
      .map((item: any) => ({ type: "Project", label: item.name, item }));
    const scanResults = scans
      .filter((item: any) =>
        `${item.target} ${item.targetType} ${item.status} ${item.id}`
          .toLowerCase()
          .includes(query),
      )
      .map((item: any) => ({
        type: "Scan",
        label: `${item.targetType} scan · ${item.status}`,
        detail: item.target,
        item,
      }));
    const findingResults = findings
      .filter((item: any) =>
        `${item.title} ${item.ruleId} ${item.location} ${item.severity}`
          .toLowerCase()
          .includes(query),
      )
      .map((item: any) => ({
        type: "Finding",
        label: item.title,
        detail: `${item.severity} · ${item.location || "No location"}`,
        item,
      }));
    return [...projectResults, ...scanResults, ...findingResults].slice(0, 8);
  }, [search, projects, scans, findings]);
  const openSearchResult = (result: any) => {
    if (result.type === "Project") chooseProject(result.item.id);
    if (result.type === "Scan") {
      setSelectedScan(result.item);
      setPage("Project");
      setProjectTab("Findings");
    }
    if (result.type === "Finding") {
      const scan = scans.find(
        (item: any) => String(item.id) === String(result.item.scanId),
      );
      setSelectedScan(scan || null);
      setPage("Project");
      setProjectTab("Findings");
    }
    setSearch("");
    setSearchOpen(false);
  };
  const openNotification = async (notification: any) => {
    if (!notification.readAt) {
      await api(`/v1/projects/${projectId}/notifications/${notification.id}`, {
        method: "PATCH",
      }).catch((problem) => setError(problem.message));
    }
    const scanId = notification.link?.match(/\/scans\/([^/?#]+)/)?.[1];
    const scan = scans.find((item: any) => String(item.id) === scanId);
    if (scan) {
      setSelectedScan(scan);
      setPage("Project");
      setProjectTab("Findings");
    } else {
      setPage("Project");
      setProjectTab("Scans");
    }
    setNotificationsOpen(false);
    loadLiveProject();
  };
  const readAllNotifications = async () => {
    await api(`/v1/projects/${projectId}/notifications/read-all`, {
      method: "POST",
    }).catch((problem) => setError(problem.message));
    loadLiveProject();
  };
  if (!sessionReady) return <LoadingState />;
  if (!user)
    return (
      <LoginPage
        onLogin={acceptLogin}
      />
    );
  return (
    <AppShell collapsed={sidebarCollapsed} sidebar={<Sidebar page={page} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed((current) => !current)} onNavigate={setPage} />}>
        <TopBar page={page} projectName={project.name} user={user} role={project.role}
          live={Boolean(lastSyncedAt)} search={search} searchOpen={searchOpen}
          searchResults={searchResults} notifications={notifications.notifications || []}
          notificationsOpen={notificationsOpen}
          onSearchChange={(value) => { setSearch(value); setSearchOpen(true); }}
          onSearchOpen={() => { setSearchOpen(true); setNotificationsOpen(false); }}
          onSearchClose={() => setSearchOpen(false)}
          onSearchSelect={openSearchResult}
          onToggleNotifications={() => { setNotificationsOpen((open) => !open); setSearchOpen(false); }}
          onReadAllNotifications={readAllNotifications}
          onNotificationSelect={openNotification}
          onSignOut={() => { void signOut().catch((problem: Error) => setError(problem.message)); }}
        />
        <main>
          <ErrorAlert message={error} />
          {page === "Dashboard" && (
            <Dashboard
              projects={projects}
              scans={scans}
              scanProfiles={scanProfiles}
              findings={findings}
              onProject={chooseProject}
              onScan={() => {
                setPage("Project");
                setProjectTab("Scans");
              }}
              onManage={() => {
                setPage("Project");
                setProjectTab("Settings");
                setSelectedScan(null);
              }}
              onViewScan={(scan: any) => {
                setSelectedScan(scan);
                setPage("Project");
                setProjectTab("Findings");
              }}
            />
          )}
          {page === "Projects" && (
            <ProjectsPage
              projects={projects}
              api={api}
              choose={chooseProject}
              reload={loadProjects}
            />
          )}{" "}
          {page === "Project" && (
            <ProjectWorkspace
              project={project}
              tab={projectTab}
              setTab={setProjectTab}
              dashboard={dashboard}
              repos={repos}
              documents={documents}
              globalDocuments={globalDocuments}
              scans={scans}
              scanProfiles={scanProfiles}
              scanTypes={scanTypes}
              findings={findings}
              members={members}
              integrations={integrations}
              notifications={notifications}
              telegram={telegram}
              aiSettings={aiSettings}
              selectedScan={selectedScan}
              setSelectedScan={setSelectedScan}
              api={api}
              reload={loadProject}
            />
          )}{" "}
          {page === "Scans" && (
            <AllScans
              scans={scans}
              projects={projects}
              onOpen={() => {
                setPage("Project");
                setProjectTab("Scans");
                setSelectedScan(null);
              }}
              onView={(scan: any) => {
                setSelectedScan(scan);
                setPage("Project");
                setProjectTab("Findings");
              }}
            />
          )}
          {page === "Findings" && (
            <Findings
              findings={findings}
              search={search}
              role={project.role}
              members={members.members}
              api={api}
              reload={loadProject}
            />
          )}{" "}
          {page === "Policies" && <Policies />}
          {page === "Integrations" && (
            <IntegrationPage items={integrations} onManage={(item: any) => {
              setPage("Project");
              setProjectTab(item.id === "github" ? "Sources" : "Settings");
            }} />
          )}{" "}
          {page === "Reports" && (
            <Reports project={project} findings={findings} scans={scans} />
          )}{" "}
          {page === "Insights" && <Insights projects={projects} scans={scans} findings={findings} metrics={insightsData} />}
          {page === "Knowledge Base" && <KnowledgeBase documents={documents} globalDocuments={globalDocuments} onManage={() => { setPage("Project"); setProjectTab("Sources"); }} />}
          {page === "AI Assistant" && <AIChat project={project} findings={findings} api={api} />}
          {page === "AI Guardrails" && <Guardrails settings={aiGuardrails} governance={governanceData} api={api} reload={loadProject} />}
          {page === "Settings" && (
            <Settings
              project={project}
              members={members}
              notifications={notifications}
              telegram={telegram}
              aiSettings={aiSettings}
              api={api}
              reload={loadProject}
            />
          )}
        </main>
    </AppShell>
  );
}
