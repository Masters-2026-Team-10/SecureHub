import type { ReactNode } from "react";
export function AppShell({
  collapsed,
  mobileOpen,
  onMobileClose,
  sidebar,
  children,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  onMobileClose: () => void;
  sidebar: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`shell ${collapsed ? "navcollapsed" : ""}`}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {mobileOpen && (
        <button
          className="mobile-nav-backdrop"
          aria-label="Close navigation"
          onClick={onMobileClose}
        />
      )}
      {sidebar}
      <div className="workspace">{children}</div>
    </div>
  );
}
