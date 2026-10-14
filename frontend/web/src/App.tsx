import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { apiRequest } from "./api/client";
import { projectsApi } from "./api/endpoints/projects";
import { scansApi } from "./api/endpoints/scans";
import { LoginPage } from "./auth/LoginPage";
import { cognitoEnabled } from "./config/cognito";
import { useAuth } from "./auth/useAuth";
import { ErrorAlert } from "./components/ErrorAlert";
import { LoadingState } from "./components/LoadingState";
import { usePolling } from "./hooks/usePolling";
import { useScans } from "./features/scans/useScans";
import { PageErrorBoundary } from "./components/PageErrorBoundary";
import { lazyPage } from "./lib/lazyPage";
import { AppShell } from "./layout/AppShell";
import { Sidebar } from "./layout/Sidebar";
import { ConnectivityBanner } from "./components/ConnectivityBanner";
import { TopBar } from "./layout/TopBar";
import type { SearchResult } from "./layout/Search";
import type { NotificationItem } from "./layout/NotificationPanel";
import type { LoginSession, Project, Scan } from "./types/domain";
import type { ScanProfile } from "./features/scans/scan.types";
import { isActiveScan } from "./features/scans/scanStatus";
import {
  EMPTY_PROJECT_DATA,
  LIKELY_NEXT_RESOURCES,
  NOTIFICATIONS_POLL_MS,
  SHELL_RESOURCES,
  canPrefetch,
  fetchResource,
  liveResourcesFor,
  pollInterval,
  resourcesFor,
  IDLE_POLL_STEPS_MS,
  type ProjectData,
  type ResourceKey,
} from "./features/projects/projectData";
import { FINDINGS_LIMIT } from "./api/limits";
import { accountLabel } from "./lib/format";
import { sortProjects } from "./features/projects/projectList";
import {
  activeDestination,
  isProjectDestination,
  legacyPathRedirect,
  pagePath,
  projectPath,
  resolveRoute,
  type Page,
  type ProjectTab,
} from "./routes";

const NO_PROJECTS_ASSIGNED = "No projects assigned";

const MAX_QUIET_POLLS = IDLE_POLL_STEPS_MS.length - 1;

type LoadedResources = { projectId: string; keys: ReadonlySet<ResourceKey> };
const NOTHING_LOADED: LoadedResources = { projectId: "", keys: new Set() };

// Each console page is its own chunk, so sign-in and every page load only the code they show.
const PAGE_LOADERS = {
  workspace: () =>
    import("./features/projects/ProjectWorkspace").then(
      (module) => module.ProjectWorkspace,
    ),
  projects: () =>
    import("./features/projects/ProjectsPage").then(
      (module) => module.ProjectsPage,
    ),
  policies: () =>
    import("./features/settings/PoliciesPage").then(
      (module) => module.Policies,
    ),
  integrations: () =>
    import("./features/settings/IntegrationsPage").then(
      (module) => module.IntegrationPage,
    ),
  knowledgeBase: () =>
    import("./features/intelligence/KnowledgeBasePage").then(
      (module) => module.KnowledgeBase,
    ),
  settings: () =>
    import("./features/settings/SettingsPage").then(
      (module) => module.Settings,
    ),
  aiChat: () =>
    import("./features/ai/AIAssistantPage").then((module) => module.AIChat),
  changePassword: () =>
    import("./auth/ChangePasswordDialog").then(
      (module) => module.ChangePasswordDialog,
    ),
  // Cognito-only pages (PR #13); they pull in Amplify, so they load on demand.
  register: () =>
    import("./auth/RegisterPage").then((module) => module.RegisterPage),
  confirmEmail: () =>
    import("./auth/ConfirmRegistrationPage").then(
      (module) => module.ConfirmRegistrationPage,
    ),
  setupMfa: () =>
    import("./auth/SetupMfaPage").then((module) => module.SetupMfaPage),
  mfa: () =>
    import("./auth/MfaChallengePage").then((module) => module.MfaChallengePage),
};
const ProjectWorkspace = lazyPage(PAGE_LOADERS.workspace);
const ProjectsPage = lazyPage(PAGE_LOADERS.projects);
const Policies = lazyPage(PAGE_LOADERS.policies);
const IntegrationPage = lazyPage(PAGE_LOADERS.integrations);
const KnowledgeBase = lazyPage(PAGE_LOADERS.knowledgeBase);
const Settings = lazyPage(PAGE_LOADERS.settings);
const AIChat = lazyPage(PAGE_LOADERS.aiChat);
const ChangePasswordDialog = lazyPage(PAGE_LOADERS.changePassword);
const RegisterPage = lazyPage(PAGE_LOADERS.register);
const ConfirmRegistrationPage = lazyPage(PAGE_LOADERS.confirmEmail);
const SetupMfaPage = lazyPage(PAGE_LOADERS.setupMfa);
const MfaChallengePage = lazyPage(PAGE_LOADERS.mfa);

/** The code chunk a route renders, so it can download alongside the route's data. */
function pageLoader(page: Page | "Not Found", tab: ProjectTab) {
  if (page === "Project" || page === "Dashboard")
    return tab === "Settings" ? PAGE_LOADERS.settings : PAGE_LOADERS.workspace;
  const byPage: Partial<Record<Page, () => Promise<unknown>>> = {
    Projects: PAGE_LOADERS.projects,
    Policies: PAGE_LOADERS.policies,
    Integrations: PAGE_LOADERS.integrations,
    "Knowledge Base": PAGE_LOADERS.knowledgeBase,
    "AI Assistant": PAGE_LOADERS.aiChat,
  };
  return page === "Not Found" ? undefined : byPage[page];
}

function destinationPath(destination: string, projectId: string, search = "") {
  if (isProjectDestination(destination)) {
    const path = projectPath(projectId, destination);
    if (destination === "Settings") {
      const params = new URLSearchParams(
        search.startsWith("?") ? search.slice(1) : search,
      );
      const raw = params.get("section") || params.get("tab") || "";
      return /notif/i.test(raw) ? `${path}?section=notifications` : path;
    }
    return path;
  }
  return pagePath(destination as Page, projectId);
}

export default function App() {
  const [signingOut, setSigningOut] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [registrationEmail, setRegistrationEmail] = useState("");
  const [requiresTotpCode, setRequiresTotpCode] = useState(false);
  const [totpSetupUri, setTotpSetupUri] = useState("");
  const closePasswordDialog = useCallback(() => setChangingPassword(false), []);
  const {
    email: user,
    displayName,
    ready: sessionReady,
    acceptLogin,
    signOut,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const route = resolveRoute(location.pathname);
  const page = route?.page || "Not Found";
  const projectTab = route?.tab || "Overview";
  useEffect(() => {
    if (location.pathname === "/login") return;
    // Errors surface through the lazy page and its error boundary.
    void pageLoader(page, projectTab)?.().catch(() => undefined);
  }, [location.pathname, page, projectTab]);
  const [selectedScan, setSelectedScan] = useState<Scan | null>(null),
    [projects, setProjects] = useState<Project[]>([]),
    [projectsStatus, setProjectsStatus] = useState<
      "loading" | "ready" | "error"
    >("loading"),
    [data, setData] = useState<ProjectData>(EMPTY_PROJECT_DATA),
    [loaded, setLoaded] = useState<LoadedResources>(NOTHING_LOADED),
    [quietPolls, setQuietPolls] = useState(0),
    [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [searchOpen, setSearchOpen] = useState(false),
    [notificationsOpen, setNotificationsOpen] = useState(false);
  // The remembered project is used only once the signed-in user's projects
  // confirm access, so a project from another account is never requested.
  const storedProject = localStorage.getItem("project") || "";
  const storedProjectAccessible =
    projectsStatus === "ready" &&
    projects.some((item) => String(item.id) === storedProject);
  const projectId =
    route?.projectId || (storedProjectAccessible ? storedProject : "");
  useEffect(() => {
    if (projectsStatus === "ready" && storedProject && !storedProjectAccessible)
      localStorage.removeItem("project");
  }, [projectsStatus, storedProject, storedProjectAccessible]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);
  const { scans, findings, notifications } = data;
  const api = apiRequest;
  const activeProjectId = useRef(projectId);
  activeProjectId.current = projectId;
  const profileEpoch = useRef(0);
  const rankedProjects = useMemo(
    () => sortProjects(projects, "name"),
    [projects],
  );
  const accessibleProject = rankedProjects.find(
    (item) => String(item.id) === String(projectId),
  );
  const workspaceProject =
    accessibleProject ||
    rankedProjects.find(
      (item) =>
        String(item.id) === String(localStorage.getItem("project") || ""),
    ) ||
    rankedProjects[0];
  const workspaceProjectId = workspaceProject
    ? String(workspaceProject.id)
    : "";
  const navigateSidebar = (next: string) => {
    closeMobileNav();
    const targetId = workspaceProject ? String(workspaceProject.id) : "";
    if (next === "Projects" || next === "Policies") {
      navigate(pagePath(next, targetId));
      return;
    }
    if (!targetId) {
      navigate("/projects?notice=no-projects");
      return;
    }
    localStorage.setItem("project", targetId);
    if (isProjectDestination(next) || next === "Overview") {
      navigate(projectPath(targetId, next as ProjectTab));
      return;
    }
    navigate(pagePath(next as Page, targetId));
  };
  useEffect(() => {
    if (workspaceProjectId) localStorage.setItem("project", workspaceProjectId);
  }, [workspaceProjectId]);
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
        .then((list) => {
          setProjects(list);
          setProjectsStatus("ready");
          return list;
        })
        .catch((problem: Error) => {
          setProjectsStatus("error");
          setError(problem.message);
          throw problem;
        }),
    [],
  );
  const dataRef = useRef(data);
  dataRef.current = data;
  // Each page loads only what it shows; data already loaded for the project is kept.
  const pageResources = resourcesFor(page, projectTab);
  const neededKeys = useMemo(
    () => [...new Set([...SHELL_RESOURCES, ...pageResources])],
    [pageResources],
  );
  const liveKeys = liveResourcesFor(page, projectTab);
  const loadResources = useCallback(
    (keys: readonly ResourceKey[], signal?: AbortSignal) => {
      const requestedProject = projectId;
      if (!requestedProject || !keys.length) return Promise.resolve(false);
      const startedProfiles = profileEpoch.current;
      return Promise.allSettled(
        keys.map((key) => fetchResource(key, requestedProject, signal)),
      ).then((results) => {
        if (signal?.aborted || activeProjectId.current !== requestedProject)
          return false;
        const updates: Partial<Record<ResourceKey, unknown>> = {};
        results.forEach((result, index) => {
          const key = keys[index];
          if (result.status !== "fulfilled") return;
          if (
            key === "scanProfiles" &&
            startedProfiles !== profileEpoch.current
          )
            return;
          if (
            JSON.stringify(result.value) !==
            JSON.stringify(dataRef.current[key])
          )
            updates[key] = result.value;
        });
        const changed = Object.keys(updates).length > 0;
        if (changed)
          setData((current) => ({ ...current, ...(updates as ProjectData) }));
        setLoaded((current) => {
          const known =
            current.projectId === requestedProject ? current.keys : new Set();
          if (keys.every((key) => known.has(key))) return current;
          return {
            projectId: requestedProject,
            keys: new Set([...(known as Set<ResourceKey>), ...keys]),
          };
        });
        setLastSyncedAt(new Date());
        const failed = results.find((result) => result.status === "rejected");
        setError(
          failed && failed.status === "rejected"
            ? failed.reason instanceof Error
              ? failed.reason.message
              : "Could not load the project."
            : "",
        );
        return changed;
      });
    },
    [projectId],
  );
  const reloadPage = useCallback(
    () => loadResources(neededKeys),
    [loadResources, neededKeys],
  );
  const reloadProfiles = useCallback(async () => {
    const requested = projectId;
    const started = profileEpoch.current;
    const list = await scansApi.profiles(requested);
    if (activeProjectId.current !== requested) {
      throw new Error(
        "Project changed before the configuration list was applied.",
      );
    }
    if (started !== profileEpoch.current) return list;
    setData((current) => ({ ...current, scanProfiles: list }));
    return list;
  }, [projectId]);
  const applyProfileUpdate = useCallback((profile: ScanProfile) => {
    profileEpoch.current += 1;
    setData((current) => {
      const exists = current.scanProfiles.some(
        (item) => item.id === profile.id,
      );
      return {
        ...current,
        scanProfiles: exists
          ? current.scanProfiles.map((item) =>
              item.id === profile.id ? profile : item,
            )
          : [...current.scanProfiles, profile],
      };
    });
  }, []);
  useEffect(() => {
    if (!user) return;
    void loadProjects().catch(() => undefined);
  }, [user, loadProjects, projectId]);
  useEffect(() => {
    if (!user || !projectId) return;
    const controller = new AbortController();
    setQuietPolls(0);
    void loadResources(neededKeys, controller.signal);
    return () => controller.abort();
  }, [user, projectId, neededKeys, loadResources]);
  const pageReady =
    Boolean(projectId) &&
    loaded.projectId === projectId &&
    neededKeys.every((key) => loaded.keys.has(key));
  // Once the page is ready, fetch the pages people usually open next while the network is idle.
  useEffect(() => {
    if (!user || !pageReady || !canPrefetch()) return;
    const missing = LIKELY_NEXT_RESOURCES.filter(
      (key) => !loaded.keys.has(key),
    );
    if (!missing.length) return;
    const controller = new AbortController();
    const run = () => void loadResources(missing, controller.signal);
    // Idle-callback and timeout handles are separate ID spaces; clear each with its own API.
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(run, { timeout: 4000 });
      return () => {
        controller.abort();
        window.cancelIdleCallback(handle);
      };
    }
    const handle = window.setTimeout(run, 1500);
    return () => {
      controller.abort();
      window.clearTimeout(handle);
    };
  }, [user, pageReady, loaded, loadResources]);
  const hasActiveScan = scans.some((scan) => isActiveScan(scan.status));
  // Poll only what the visible page shows; back off while nothing changes.
  const intervalMs = pollInterval(hasActiveScan, quietPolls);
  const recordPoll = useCallback(
    (changed: boolean) =>
      setQuietPolls((quiet) =>
        changed ? 0 : Math.min(quiet + 1, MAX_QUIET_POLLS),
      ),
    [],
  );
  useScans(
    projectId,
    Boolean(user && pageReady && neededKeys.includes("scans")),
    intervalMs,
    (nextScans) => {
      if (activeProjectId.current !== projectId) return;
      const changed =
        JSON.stringify(nextScans) !== JSON.stringify(dataRef.current.scans);
      recordPoll(changed);
      setLastSyncedAt(new Date());
      if (!changed) return;
      setData((current) => ({ ...current, scans: nextScans }));
      setSelectedScan((current) =>
        current
          ? nextScans.find((scan) => scan.id === current.id) || current
          : null,
      );
    },
    (problem) => setError(problem.message),
  );
  const pollLive = useCallback(
    (signal: AbortSignal) => loadResources(liveKeys, signal).then(recordPoll),
    [loadResources, liveKeys, recordPoll],
  );
  usePolling(
    pollLive,
    intervalMs,
    Boolean(user && pageReady && liveKeys.length),
    `${projectId}:${liveKeys.join(",")}`,
  );
  const pollNotifications = useCallback(
    (signal: AbortSignal) => loadResources(SHELL_RESOURCES, signal),
    [loadResources],
  );
  usePolling(
    pollNotifications,
    NOTIFICATIONS_POLL_MS,
    Boolean(user && projectId),
    projectId,
  );
  const project: Project = accessibleProject || {
    id: projectId,
    name: workspaceProject?.name || NO_PROJECTS_ASSIGNED,
    role: "VIEWER",
  };
  const chooseProject = (id: string, options?: { created?: boolean }) => {
    localStorage.setItem("project", id);
    activeProjectId.current = id;
    profileEpoch.current += 1;
    setData(EMPTY_PROJECT_DATA);
    setLoaded(NOTHING_LOADED);
    setLastSyncedAt(null);
    setError("");
    const current = activeDestination(page, projectTab);
    const nextPath =
      page === "Projects" || page === "Dashboard" || page === "Not Found"
        ? projectPath(id, "Overview")
        : destinationPath(current, id, location.search);
    navigate(nextPath, {
      state: options?.created ? { created: true } : null,
    });
    setSelectedScan(null);
  };
  const rememberProject = (project: Project) => {
    setProjects((current) =>
      current.some((item) => item.id === project.id)
        ? current
        : [...current, project],
    );
    setProjectsStatus("ready");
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
      const target = new URL(
        projectPath(projectId, "Findings", scan?.id),
        window.location.origin,
      );
      target.searchParams.set("finding", result.item.id);
      navigate(target.pathname + target.search);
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
    } else if (accessibleProject) {
      navigate(projectPath(projectId, "Overview"));
    }
    setNotificationsOpen(false);
    void loadResources([...SHELL_RESOURCES, ...liveKeys]);
  };
  const readAllNotifications = async () => {
    await api(`/v1/projects/${projectId}/notifications/read-all`, {
      method: "POST",
    }).catch((problem) => setError(problem.message));
    void loadResources(SHELL_RESOURCES);
  };
  if (!sessionReady) return <LoadingState />;
  const enterWorkspace = (session: LoginSession) => {
    acceptLogin(session);
    void PAGE_LOADERS.workspace().catch(() => undefined);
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
  };
  // Cognito-only routes (PR #13): MFA setup/code, registration, email confirmation.
  const cognitoPage = (page: React.ReactNode) => (
    <Suspense fallback={<LoadingState />}>{page}</Suspense>
  );
  if (cognitoEnabled && !user && location.pathname === "/setup-mfa") {
    if (!totpSetupUri) return <Navigate to="/login" replace />;
    return cognitoPage(
      <SetupMfaPage
        setupUri={totpSetupUri}
        onComplete={(session: LoginSession) => {
          setTotpSetupUri("");
          enterWorkspace(session);
        }}
      />,
    );
  }
  if (cognitoEnabled && !user && location.pathname === "/mfa") {
    if (!requiresTotpCode) return <Navigate to="/login" replace />;
    return cognitoPage(
      <MfaChallengePage
        onComplete={(session: LoginSession) => {
          setRequiresTotpCode(false);
          enterWorkspace(session);
        }}
      />,
    );
  }
  if (cognitoEnabled && !user && location.pathname === "/register")
    return cognitoPage(
      <RegisterPage
        onRegistered={(email: string) => {
          setRegistrationEmail(email);
          navigate("/confirm-email");
        }}
      />,
    );
  if (cognitoEnabled && !user && location.pathname === "/confirm-email") {
    if (!registrationEmail) return <Navigate to="/register" replace />;
    return cognitoPage(
      <ConfirmRegistrationPage
        email={registrationEmail}
        onConfirmed={() => navigate("/login", { replace: true })}
      />,
    );
  }
  if (!user && location.pathname !== "/login")
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  if (!user)
    return (
      <LoginPage
        onLogin={enterWorkspace}
        onCognitoStep={(result) => {
          if (result.status === "totpSetup") {
            setTotpSetupUri(result.setupUri);
            navigate("/setup-mfa", { state: location.state });
          } else {
            setRequiresTotpCode(true);
            navigate("/mfa", { replace: true, state: location.state });
          }
        }}
      />
    );
  if (location.pathname === "/login") return <Navigate to="/" replace />;
  const legacy = legacyPathRedirect(location.pathname, location.search);
  const currentLocation = location.pathname + location.search;
  if (legacy && legacy !== currentLocation) {
    return <Navigate to={legacy} replace />;
  }
  if (location.pathname === "/") {
    if (projectsStatus === "loading") return <LoadingState />;
    if (projectsStatus === "error") {
      return <Navigate to="/projects" replace />;
    }
  }
  if (projectsStatus === "ready") {
    if (location.pathname === "/") {
      const firstProjectId = rankedProjects[0]
        ? String(rankedProjects[0].id)
        : "";
      return firstProjectId ? (
        <Navigate to={projectPath(firstProjectId, "Overview")} replace />
      ) : (
        <Navigate to="/projects?notice=no-projects" replace />
      );
    }
    const askingToSelect =
      location.pathname === "/projects" &&
      new URLSearchParams(location.search).get("notice") === "select-project";
    if (askingToSelect && workspaceProjectId) {
      return (
        <Navigate to={projectPath(workspaceProjectId, "Overview")} replace />
      );
    }
    if (route?.projectId && !accessibleProject) {
      return workspaceProjectId ? (
        <Navigate
          to={projectPath(workspaceProjectId, projectTab || "Overview")}
          replace
        />
      ) : (
        <Navigate to="/projects?notice=no-projects" replace />
      );
    }
  }
  const currentPage = activeDestination(page, projectTab);
  return (
    <AppShell
      collapsed={sidebarCollapsed}
      mobileOpen={mobileNavOpen}
      onMobileClose={closeMobileNav}
      sidebar={
        <Sidebar
          page={currentPage}
          projectName={workspaceProject?.name || NO_PROJECTS_ASSIGNED}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileNavOpen}
          onMobileClose={closeMobileNav}
          onToggle={() => setSidebarCollapsed((current) => !current)}
          onNavigate={navigateSidebar}
        />
      }
    >
      <TopBar
        page={page === "Dashboard" ? "Overview" : page}
        projectTab={projectTab}
        projectName={workspaceProject?.name || NO_PROJECTS_ASSIGNED}
        projects={rankedProjects}
        projectId={workspaceProjectId}
        onChooseProject={chooseProject}
        onOpenNavigation={() => setMobileNavOpen(true)}
        showProjectContext={page !== "Not Found"}
        accountName={accountLabel(displayName, user)}
        accountEmail={user}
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
        onChangePassword={
          cognitoEnabled ? undefined : () => setChangingPassword(true)
        }
        signingOut={signingOut}
        onSignOut={() => {
          if (signingOut) return;
          setSigningOut(true);
          void signOut()
            .catch((problem: Error) => setError(problem.message))
            .finally(() => setSigningOut(false));
        }}
      />
      {changingPassword && (
        <Suspense fallback={null}>
          <ChangePasswordDialog open onClose={closePasswordDialog} />
        </Suspense>
      )}
      <main id="main-content" tabIndex={-1}>
        <ConnectivityBanner />
        <ErrorAlert message={error} />
        <PageErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<LoadingState />}>
            {!pageReady &&
              !["Projects", "Policies", "Not Found"].includes(page) &&
              !error && <LoadingState />}
            {page === "Projects" && (
              <ProjectsPage
                projects={projects}
                status={projectsStatus}
                choose={chooseProject}
                reload={loadProjects}
                onCreated={rememberProject}
              />
            )}
            {page === "Project" && pageReady && projectTab === "Settings" && (
              <Settings
                projectId={projectId}
                project={project}
                projects={projects}
                notifications={notifications}
                telegram={data.telegram}
                callerEmail={user}
                api={api}
                reload={reloadPage}
                onChooseProject={chooseProject}
              />
            )}
            {page === "Project" &&
              pageReady &&
              projectTab !== "Settings" &&
              projectTab !== "Sources" && (
                <ProjectWorkspace
                  projectId={projectId}
                  project={project}
                  tab={projectTab}
                  setTab={(tab) =>
                    navigate(projectPath(projectId, tab as ProjectTab))
                  }
                  dashboard={data.dashboard}
                  repos={data.repos}
                  scans={scans}
                  scanProfiles={data.scanProfiles}
                  scanTypes={data.scanTypes}
                  findings={findings}
                  members={data.members}
                  selectedScan={selectedScan}
                  setSelectedScan={setSelectedScan}
                  onViewScan={viewScan}
                  findingsCapped={findings.length >= FINDINGS_LIMIT}
                  insights={data.insights}
                  api={api}
                  reload={reloadPage}
                  reloadProfiles={reloadProfiles}
                  onProfileUpdated={applyProfileUpdate}
                />
              )}
            {page === "Policies" && <Policies />}
            {page === "Integrations" && pageReady && (
              <IntegrationPage
                items={data.integrations}
                onManage={(item) => {
                  if (item.id === "github") {
                    navigate(projectPath(projectId, "Scans"));
                    return;
                  }
                  if (item.id === "telegram") {
                    navigate(
                      `${projectPath(projectId, "Settings")}?section=notifications`,
                    );
                  }
                }}
              />
            )}
            {(page === "Reports" || page === "Insights") &&
              workspaceProjectId && (
                <Navigate
                  to={projectPath(workspaceProjectId, "Overview")}
                  replace
                />
              )}
            {page === "Knowledge Base" && pageReady && (
              <KnowledgeBase
                projectId={projectId}
                role={project.role}
                documents={data.documents}
                globalDocuments={data.globalDocuments}
                reload={reloadPage}
              />
            )}
            {page === "AI Assistant" && pageReady && (
              <AIChat
                projectId={projectId}
                project={project}
                findings={findings}
                api={api}
              />
            )}
            {page === "Not Found" && (
              <section className="card">
                <h1>Page not found</h1>
                <p>This address does not match a SecureHub page.</p>
                <button
                  className="primary"
                  onClick={() => navigate("/projects")}
                >
                  Go to projects
                </button>
              </section>
            )}
          </Suspense>
        </PageErrorBoundary>
      </main>
    </AppShell>
  );
}
