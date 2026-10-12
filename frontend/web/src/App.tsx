import { SetupMfaPage } from "./auth/SetupMfaPage";
import { MfaChallengePage } from "./auth/MfaChallengePage";
import type { LoginSession } from "./types/domain";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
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
import type { SearchResult } from "./layout/Search";
import type { NotificationItem } from "./layout/NotificationPanel";
import type {
  AiSettings,
  Finding,
  GlobalDocuments,
  Project,
  ProjectDashboard,
  ProjectMembers,
  ProjectNotifications,
  Repository,
  Scan,
  SecurityDocument,
  TelegramStatus,
} from "./types/domain";
import type {
  ScanProfile,
  ScanTypeDefinition,
} from "./features/scans/scan.types";
import type { Integration } from "./features/settings/IntegrationsPage";
import type { AiGuardrailSettings, AiGovernance } from "./features/ai/ai.types";
import type { InsightMetrics } from "./features/intelligence/InsightsPage";
import {
  pagePath,
  projectPath,
  resolveRoute,
  type Page,
  type ProjectTab,
} from "./routes";
import { RegisterPage } from "./auth/RegisterPage";
import { ConfirmRegistrationPage } from "./auth/ConfirmRegistrationPage";
const DEMO = "00000000-0000-0000-0000-000000000001";
export default function App() {
  const [registrationEmail, setRegistrationEmail] = useState("");
  const [requiresTotpCode, setRequiresTotpCode] = useState(false);
  const [totpSetupUri, setTotpSetupUri] = useState("");
  const { email: user, ready: sessionReady, acceptLogin, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const route = resolveRoute(location.pathname);
  const projectId = route?.projectId || localStorage.getItem("project") || DEMO;
  const page = route?.page || "Not Found";
  const projectTab = route?.tab || "Overview";
  const setPage = (next: string) => navigate(pagePath(next as Page, projectId));
  const setProjectTab = (next: string) =>
    navigate(projectPath(projectId, next as ProjectTab));
  const [selectedScan, setSelectedScan] = useState<Scan | null>(null),
    [projects, setProjects] = useState<Project[]>([]),
    [dashboard, setDashboard] = useState<ProjectDashboard>({}),
    [scans, setScans] = useState<Scan[]>([]),
    [scanProfiles, setScanProfiles] = useState<ScanProfile[]>([]),
    [scanTypes, setScanTypes] = useState<ScanTypeDefinition[]>([]),
    [findings, setFindings] = useState<Finding[]>([]),
    [repos, setRepos] = useState<Repository[]>([]),
    [documents, setDocuments] = useState<SecurityDocument[]>([]),
    [globalDocuments, setGlobalDocuments] = useState<GlobalDocuments>({
      canManage: false,
      documents: [],
    }),
    [members, setMembers] = useState<ProjectMembers>({
      members: [],
      invitations: [],
    }),
    [integrations, setIntegrations] = useState<Integration[]>([]),
    [notifications, setNotifications] = useState<ProjectNotifications>({
      preferences: {},
      notifications: [],
    }),
    [telegram, setTelegram] = useState<TelegramStatus>({
      configured: false,
      connected: false,
    }),
    [aiSettings, setAiSettings] = useState<AiSettings>({ providers: [] }),
    [aiGuardrails, setAiGuardrails] = useState<AiGuardrailSettings>({}),
    [insightsData, setInsightsData] = useState<InsightMetrics>({}),
    [governanceData, setGovernanceData] = useState<AiGovernance>({
      auditLogs: [],
    }),
    [loadedProjectId, setLoadedProjectId] = useState<string | null>(null),
    [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [searchOpen, setSearchOpen] = useState(false),
    [notificationsOpen, setNotificationsOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);
  const navigateSidebar = (next: string) => {
    closeMobileNav();
    if (next === "Sources") navigate(projectPath(projectId, "Sources"));
    else setPage(next);
  };
  const api = apiRequest;
  const activeProjectId = useRef(projectId);
  activeProjectId.current = projectId;
  useEffect(() => {
    if (route?.projectId) localStorage.setItem("project", route.projectId);
  }, [route?.projectId]);
  useEffect(() => {
    const scanId = new URLSearchParams(location.search).get("scan");
    if (route?.page === "Project" && route.tab === "Findings") {
      setSelectedScan(
        scanId
          ? scans.find((scan) => String(scan.id) === scanId) || null
          : null,
      );
    }
  }, [location.search, route?.page, route?.tab, scans]);
  const loadProjects = useCallback(
    () =>
      projectsApi
        .list()
        .then(setProjects)
        .catch((problem: Error) => setError(problem.message)),
    [],
  );
  const loadProject = useCallback(
    (signal?: AbortSignal) => {
      const requestedProject = projectId;
      const get = <T,>(path: string) => api<T>(path, { signal });
      return Promise.all([
        get<ProjectDashboard>(`/v1/projects/${requestedProject}/dashboard`),
        scansApi.list(requestedProject, signal),
        findingsApi.list(requestedProject, signal),
        get<Repository[]>(`/v1/projects/${requestedProject}/repositories`),
        get<SecurityDocument[]>(
          `/v1/projects/${requestedProject}/security-documents`,
        ),
        get<GlobalDocuments>("/v1/security-documents"),
        get<ProjectMembers>(`/v1/projects/${requestedProject}/members`),
        get<Integration[]>(`/v1/projects/${requestedProject}/integrations`),
        notificationsApi.list<ProjectNotifications>(requestedProject, signal),
        get<TelegramStatus>(`/v1/projects/${requestedProject}/telegram`),
        get<AiSettings>(`/v1/projects/${requestedProject}/ai-settings`),
        get<AiGuardrailSettings>(
          `/v1/projects/${requestedProject}/ai-guardrails`,
        ),
        get<ScanProfile[]>(`/v1/projects/${requestedProject}/scan-profiles`),
        get<InsightMetrics>(`/v1/projects/${requestedProject}/insights`),
        get<AiGovernance>(`/v1/projects/${requestedProject}/governance`),
        get<ScanTypeDefinition[]>(
          `/v1/projects/${requestedProject}/scan-types`,
        ),
      ])
        .then(
          ([
            d,
            s,
            f,
            r,
            docs,
            globalDocs,
            m,
            i,
            n,
            tg,
            ai,
            guardrails,
            profiles,
            insight,
            governance,
            types,
          ]) => {
            if (signal?.aborted || activeProjectId.current !== requestedProject)
              return;
            setDashboard(d);
            setScans(s);
            setFindings(f);
            setRepos(r);
            setDocuments(docs);
            setGlobalDocuments(globalDocs);
            setMembers(m);
            setIntegrations(i);
            setNotifications(n);
            setTelegram(tg);
            setAiSettings(ai);
            setAiGuardrails(guardrails);
            setScanProfiles(profiles);
            setInsightsData(insight);
            setGovernanceData(governance);
            setScanTypes(types);
            setLoadedProjectId(requestedProject);
            setLastSyncedAt(new Date());
            setError("");
          },
        )
        .catch((problem: Error) => {
          if (!signal?.aborted && activeProjectId.current === requestedProject)
            setError(problem.message);
        });
    },
    [projectId, api],
  );
  const loadLiveProject = useCallback(
    (signal?: AbortSignal) => {
      const requestedProject = projectId;
      return Promise.all([
        findingsApi.list(requestedProject, signal),
        notificationsApi.list<ProjectNotifications>(requestedProject, signal),
        api<ProjectDashboard>(`/v1/projects/${requestedProject}/dashboard`, {
          signal,
        }),
      ])
        .then(([nextFindings, nextNotifications, nextDashboard]) => {
          if (signal?.aborted || activeProjectId.current !== requestedProject)
            return;
          setFindings(nextFindings);
          setNotifications(nextNotifications);
          setDashboard(nextDashboard);
          setLastSyncedAt(new Date());
          setError("");
        })
        .catch((problem: Error) => {
          if (!signal?.aborted && activeProjectId.current === requestedProject)
            setError(problem.message);
        });
    },
    [projectId, api],
  );
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    void loadProjects();
    void loadProject(controller.signal);
    return () => controller.abort();
  }, [user, loadProject, loadProjects]);
  const hasActiveScan = scans.some((scan) =>
    ["QUEUED", "RUNNING"].includes(scan.status),
  );
  useScans(
    projectId,
    Boolean(user),
    hasActiveScan,
    (nextScans) => {
      if (activeProjectId.current !== projectId) return;
      setScans(nextScans);
      setSelectedScan((current) =>
        current
          ? nextScans.find((scan) => scan.id === current.id) || current
          : null,
      );
      setLastSyncedAt(new Date());
    },
    (problem) => setError(problem.message),
  );
  usePolling(
    loadLiveProject,
    hasActiveScan ? 1500 : 5000,
    Boolean(user),
    projectId,
  );
  const project: Project = projects.find(
    (p) => String(p.id) === String(projectId),
  ) || {
    id: projectId,
    name: "SecureHub Demo",
    role: "VIEWER",
  };
  const projectReady = loadedProjectId === projectId;
  const chooseProject = (id: string) => {
    localStorage.setItem("project", id);
    activeProjectId.current = id;
    setLoadedProjectId(null);
    setDashboard({});
    setScans([]);
    setScanProfiles([]);
    setScanTypes([]);
    setFindings([]);
    setRepos([]);
    setDocuments([]);
    setMembers({ members: [], invitations: [] });
    setNotifications({ preferences: {}, notifications: [] });
    setLastSyncedAt(null);
    setError("");
    navigate(projectPath(id));
    setSelectedScan(null);
  };
  const viewScan = (scan: Scan) => {
    setSelectedScan(scan);
    navigate(projectPath(projectId, "Findings", scan.id));
  };
  const searchResults = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (query.length < 2) return [];
    const projectResults: SearchResult[] = projects
      .filter((item) => item.name.toLowerCase().includes(query))
      .map((item) => ({ type: "Project", label: item.name, item }));
    const scanResults: SearchResult[] = scans
      .filter((item) =>
        `${item.target} ${item.targetType} ${item.status} ${item.id}`
          .toLowerCase()
          .includes(query),
      )
      .map((item) => ({
        type: "Scan",
        label: `${item.targetType} scan · ${item.status}`,
        detail: item.target,
        item,
      }));
    const findingResults: SearchResult[] = findings
      .filter((item) =>
        `${item.title} ${item.ruleId} ${item.location} ${item.severity}`
          .toLowerCase()
          .includes(query),
      )
      .map((item) => ({
        type: "Finding",
        label: item.title,
        detail: `${item.severity} · ${item.location || "No location"}`,
        item,
      }));
    return [...projectResults, ...scanResults, ...findingResults].slice(0, 8);
  }, [search, projects, scans, findings]);
  const openSearchResult = (result: SearchResult) => {
    if (result.type === "Project") chooseProject(result.item.id);
    if (result.type === "Scan") {
      viewScan(result.item);
    }
    if (result.type === "Finding") {
      const scan = scans.find(
        (item) => String(item.id) === String(result.item.scanId),
      );
      if (scan) viewScan(scan);
      else navigate(projectPath(projectId, "Findings"));
    }
    setSearch("");
    setSearchOpen(false);
  };
  const openNotification = async (notification: NotificationItem) => {
    if (!notification.readAt) {
      await api(`/v1/projects/${projectId}/notifications/${notification.id}`, {
        method: "PATCH",
      }).catch((problem) => setError(problem.message));
    }
    const scanId = notification.link?.match(/\/scans\/([^/?#]+)/)?.[1];
    const scan = scans.find((item) => String(item.id) === scanId);
    if (scan) {
      viewScan(scan);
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
  if (!sessionReady) return <LoadingState />;

  // Handle MFA setup before the general unauthenticated redirect.
  if (!user && location.pathname === "/setup-mfa") {
    if (!totpSetupUri) {
      return <Navigate to="/login" replace />;
    }

    return (
      <SetupMfaPage
        setupUri={totpSetupUri}
        onComplete={(session: LoginSession) => {
          acceptLogin(session);
          setTotpSetupUri("");
          navigate("/", { replace: true });
        }}
      />
    );
  }

  if (!user && location.pathname === "/mfa") {
    if (!requiresTotpCode) {
      return <Navigate to="/login" replace />;
    }

    return (
      <MfaChallengePage
        onComplete={(session: LoginSession) => {
          acceptLogin(session);
          setRequiresTotpCode(false);
          navigate("/", { replace: true });
        }}
      />
    );
  }

  // Redirect unauthenticated users to login unless they are
  // accessing registration or email confirmation.
  if (
    !user &&
    !["/login", "/register", "/confirm-email"].includes(location.pathname)
  ) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  if (!user && location.pathname === "/register") {
    return (
      <RegisterPage
        onRegistered={(email) => {
          setRegistrationEmail(email);
          navigate("/confirm-email");
        }}
      />
    );
  }

  if (!user && location.pathname === "/confirm-email") {
    if (!registrationEmail) {
      return <Navigate to="/register" replace />;
    }

    return (
      <ConfirmRegistrationPage
        email={registrationEmail}
        onConfirmed={() => navigate("/login", { replace: true })}
      />
    );
  }

  if (!user) {
    return (
      <LoginPage
        onLogin={(result) => {
          if (result.status === "totpSetup") {
            setTotpSetupUri(result.setupUri);
            navigate("/setup-mfa");
            return;
          }

          if (result.status === "totpCode") {
            setRequiresTotpCode(true);
            navigate("/mfa", {
              replace: true,
              state: location.state,
            });
            return;
          }

          acceptLogin(result.session);

          const target = (location.state as { from?: unknown } | null)?.from;

          navigate(
            typeof target === "string" &&
              target.startsWith("/") &&
              !target.startsWith("//") &&
              target !== "/login"
              ? target
              : "/",
            { replace: true },
          );
        }}
      />
    );
  }
  if (location.pathname === "/login") return <Navigate to="/" replace />;
  return (
    <AppShell
      collapsed={sidebarCollapsed}
      mobileOpen={mobileNavOpen}
      onMobileClose={closeMobileNav}
      sidebar={
        <Sidebar
          page={
            page === "Project"
              ? projectTab === "Overview"
                ? "Projects"
                : projectTab
              : page
          }
          collapsed={sidebarCollapsed}
          mobileOpen={mobileNavOpen}
          onMobileClose={closeMobileNav}
          onToggle={() => setSidebarCollapsed((current) => !current)}
          onNavigate={navigateSidebar}
        />
      }
    >
      <TopBar
        page={page}
        projectTab={projectTab}
        projectName={project.name}
        onOpenNavigation={() => setMobileNavOpen(true)}
        user={user}
        role={project.role}
        live={Boolean(lastSyncedAt)}
        search={search}
        searchOpen={searchOpen}
        searchResults={searchResults}
        notifications={notifications.notifications || []}
        notificationsOpen={notificationsOpen}
        onSearchChange={(value) => {
          setSearch(value);
          setSearchOpen(true);
        }}
        onSearchOpen={() => {
          setSearchOpen(true);
          setNotificationsOpen(false);
        }}
        onSearchClose={() => setSearchOpen(false)}
        onSearchSelect={openSearchResult}
        onToggleNotifications={() => {
          setNotificationsOpen((open) => !open);
          setSearchOpen(false);
        }}
        onReadAllNotifications={readAllNotifications}
        onNotificationSelect={openNotification}
        onSignOut={() => {
          void signOut().catch((problem: Error) => setError(problem.message));
        }}
      />
      <main>
        <ErrorAlert message={error} />
        {!projectReady &&
          !["Dashboard", "Projects", "Policies", "Not Found"].includes(page) &&
          !error && <LoadingState />}
        {page === "Dashboard" && (
          <Dashboard
            projects={projects}
            scans={scans}
            findings={findings}
            onProject={chooseProject}
            onProjects={() => setPage("Projects")}
            onScan={() => {
              setPage("Project");
              setProjectTab("Scans");
            }}
            onManage={() => {
              setPage("Project");
              setProjectTab("Settings");
              setSelectedScan(null);
            }}
            onViewScan={(scan) => {
              viewScan(scan);
            }}
          />
        )}
        {page === "Projects" && (
          <ProjectsPage
            projects={projects}
            choose={chooseProject}
            reload={loadProjects}
          />
        )}{" "}
        {page === "Project" && projectReady && (
          <ProjectWorkspace
            projectId={projectId}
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
            notifications={notifications}
            telegram={telegram}
            aiSettings={aiSettings}
            selectedScan={selectedScan}
            setSelectedScan={setSelectedScan}
            onViewScan={viewScan}
            api={api}
            reload={loadProject}
          />
        )}{" "}
        {page === "Scans" && projectReady && (
          <AllScans
            scans={scans}
            onOpen={() => {
              setPage("Project");
              setProjectTab("Scans");
              setSelectedScan(null);
            }}
            onView={(scan) => {
              viewScan(scan);
            }}
          />
        )}
        {page === "Findings" && projectReady && (
          <Findings
            projectId={projectId}
            findings={findings}
            search={search}
            projectRole={project.role}
            members={members.members}
            api={api}
            reload={loadProject}
          />
        )}{" "}
        {page === "Policies" && <Policies />}
        {page === "Integrations" && projectReady && (
          <IntegrationPage
            items={integrations}
            onManage={(item) => {
              setPage("Project");
              setProjectTab(item.id === "github" ? "Sources" : "Settings");
            }}
          />
        )}{" "}
        {page === "Reports" && projectReady && (
          <Reports project={project} findings={findings} scans={scans} />
        )}{" "}
        {page === "Insights" && projectReady && (
          <Insights scans={scans} findings={findings} metrics={insightsData} />
        )}
        {page === "Knowledge Base" && projectReady && (
          <KnowledgeBase
            documents={documents}
            globalDocuments={globalDocuments}
            onManage={() => {
              setPage("Project");
              setProjectTab("Sources");
            }}
          />
        )}
        {page === "AI Assistant" && projectReady && (
          <AIChat
            projectId={projectId}
            project={project}
            findings={findings}
            api={api}
          />
        )}
        {page === "AI Guardrails" && projectReady && (
          <Guardrails
            projectId={projectId}
            settings={aiGuardrails}
            governance={governanceData}
            api={api}
            reload={loadProject}
          />
        )}
        {page === "Settings" && projectReady && (
          <Settings
            projectId={projectId}
            project={project}
            members={members}
            notifications={notifications}
            telegram={telegram}
            aiSettings={aiSettings}
            api={api}
            reload={loadProject}
          />
        )}
        {page === "Not Found" && (
          <section className="card">
            <h1>Page not found</h1>
            <p>This address does not match a SecureHub page.</p>
            <button className="primary" onClick={() => navigate("/")}>
              Go to dashboard
            </button>
          </section>
        )}
      </main>
    </AppShell>
  );
}
