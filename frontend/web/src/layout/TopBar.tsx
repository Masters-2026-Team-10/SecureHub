import { NotificationPanel, type NotificationItem } from "./NotificationPanel";
import { Search, type SearchResult } from "./Search";

interface Props {
  page: string;
  projectTab?: string;
  projectName: string;
  onOpenNavigation: () => void;
  user: string;
  role?: string;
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
  onSignOut: () => void;
}

export function TopBar({
  page,
  projectTab,
  projectName,
  onOpenNavigation,
  user,
  role,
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
  onSignOut,
}: Props) {
  const unread = notifications.filter((item) => !item.readAt).length;
  return (
    <header className="topbar">
      <button
        className="mobile-menu"
        aria-label="Open navigation"
        onClick={onOpenNavigation}
      >
        ☰
      </button>
      <div className="crumb">
        {page === "Project" ? (
          <>
            Projects <b>›</b> {projectName} <b>›</b>{" "}
            <strong>{projectTab}</strong>
          </>
        ) : (
          <>
            {projectName} <b>›</b> <strong>{page}</strong>
          </>
        )}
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
            className="bell"
            aria-label="Notifications"
            onClick={onToggleNotifications}
          >
            ♧{unread > 0 && <em>{unread}</em>}
          </button>
          {notificationsOpen && (
            <NotificationPanel
              items={notifications}
              onReadAll={onReadAllNotifications}
              onSelect={onNotificationSelect}
            />
          )}
        </div>
        <div className="avatar">{user[0].toUpperCase()}</div>
        <div className="identity">
          <b>{user.split("@")[0]}</b>
          <small>
            {role || "Member"}
            {live ? " · Live" : ""}
          </small>
        </div>
        <button className="secondary" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </header>
  );
}
