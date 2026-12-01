import { Bell, KeyRound, LogOut, Menu } from "lucide-react";
import { IconAction } from "../components/IconAction";
import { accountInitial } from "../lib/format";
import type { Project } from "../types/domain";
import { NotificationPanel, type NotificationItem } from "./NotificationPanel";
import { Search, type SearchResult } from "./Search";

interface Props {
  page: string;
  projectTab?: string;
  projectName: string;
  showProjectContext?: boolean;
  projects?: Project[];
  projectId?: string;
  onChooseProject?: (id: string) => void;
  onOpenNavigation: () => void;
  accountName: string;
  accountEmail: string;
  live: boolean;
  search: string;
  searchOpen: boolean;
  searchResults: SearchResult[];
  notifications: NotificationItem[];
  notificationsOpen: boolean;
  onSearchChange: (value: string) => void;
  onSearchOpen: () => void;
  onSearchClose: () => void;
  onSearchSelect: (result: SearchResult) => void;
  onToggleNotifications: () => void;
  onReadAllNotifications: () => void;
  onNotificationSelect: (notification: NotificationItem) => void;
  onChangePassword: () => void;
  canChangePassword?: boolean;
  onSignOut: () => void;
  signingOut?: boolean;
}

function pageTitle(page: string, projectTab?: string) {
  if (page === "Project") return projectTab || "Overview";
  return page;
}

function ProjectContext({
  showProjectContext,
  onChooseProject,
  projects,
  projectId,
  projectName,
  title,
}: {
  showProjectContext: boolean;
  onChooseProject?: (id: string) => void;
  projects: Project[];
  projectId?: string;
  projectName: string;
  title: string;
}) {
  if (!showProjectContext) return <span className="pagetitle">{title}</span>;
  return (
    <div className="crumb">
      {onChooseProject ? (
        // Render the switch from the first frame (disabled until the list
        // arrives) so the top bar keeps its size and the page does not shift.
        <select
          className="projectswitch"
          aria-label="Active project"
          value={projects.length > 0 ? projectId : ""}
          disabled={projects.length === 0}
          onChange={(event) => onChooseProject(event.target.value)}
        >
          {projects.length > 0 ? (
            projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))
          ) : (
            <option value="">{projectName}</option>
          )}
        </select>
      ) : (
        <span className="projectname">{projectName}</span>
      )}
      {title !== "Projects" && (
        <>
          <span className="crumb-sep" aria-hidden="true">
            /
          </span>
          <span className="pagetitle">{title}</span>
        </>
      )}
    </div>
  );
}

export function TopBar({
  page,
  projectTab,
  projectName,
  showProjectContext = true,
  projects = [],
  projectId,
  onChooseProject,
  onOpenNavigation,
  accountName,
  accountEmail,
  live,
  search,
  searchOpen,
  searchResults,
  notifications,
  notificationsOpen,
  onSearchChange,
  onSearchOpen,
  onSearchClose,
  onSearchSelect,
  onToggleNotifications,
  onReadAllNotifications,
  onNotificationSelect,
  onChangePassword,
  canChangePassword = true,
  onSignOut,
  signingOut,
}: Props) {
  const unread = notifications.filter((item) => !item.readAt).length;
  const title = pageTitle(page, projectTab);
  const identityTitle =
    accountEmail && accountName !== accountEmail
      ? `${accountName} · ${accountEmail}`
      : accountEmail || accountName;
  return (
    <header className="topbar">
      <button
        className="mobile-menu iconbutton ghost"
        aria-label="Open navigation"
        onClick={onOpenNavigation}
      >
        <Menu size={18} />
      </button>
      <div className="topcontext">
        <ProjectContext
          showProjectContext={showProjectContext}
          onChooseProject={onChooseProject}
          projects={projects}
          projectId={projectId}
          projectName={projectName}
          title={title}
        />
      </div>
      <div className="topactions">
        <Search
          value={search}
          results={searchResults}
          open={searchOpen}
          onChange={onSearchChange}
          onOpen={onSearchOpen}
          onClose={onSearchClose}
          onSelect={onSearchSelect}
        />
        <div className="notificationbox">
          <button
            className="bell iconbutton ghost"
            aria-label={
              unread ? `Notifications, ${unread} unread` : "Notifications"
            }
            aria-expanded={notificationsOpen}
            onClick={onToggleNotifications}
          >
            <Bell size={18} />
            {unread > 0 && <em>{unread}</em>}
          </button>
          {notificationsOpen && (
            <NotificationPanel
              items={notifications}
              onReadAll={onReadAllNotifications}
              onSelect={onNotificationSelect}
            />
          )}
        </div>
        <div className="identity" title={identityTitle}>
          <div className="avatar" aria-hidden="true">
            {accountInitial(accountName)}
          </div>
          <div className="identity-text">
            <b>{accountName}</b>
            <small>
              <span className={live ? "livedot on" : "livedot"} />
              {live ? "Live" : "Idle"}
            </small>
          </div>
        </div>
        {canChangePassword && (
          <IconAction label="Change password" onClick={onChangePassword}>
            <KeyRound size={18} />
          </IconAction>
        )}
        <IconAction
          className="signout"
          label={signingOut ? "Signing out" : "Sign out"}
          disabled={signingOut}
          onClick={onSignOut}
        >
          <LogOut size={18} />
        </IconAction>
      </div>
    </header>
  );
}
