import { Fragment, useEffect, useRef } from "react";

const NAVIGATION = [
  ["Dashboard", "⌂"],
  ["Projects", "▣"],
  ["Sources", "⌘"],
  ["Scans", "▷"],
  ["Findings", "◇"],
  ["Policies", "✓"],
  ["Integrations", "⌁"],
  ["Reports", "▤"],
  ["Insights", "◉"],
  ["Knowledge Base", "▥"],
  ["AI Assistant", "✦"],
  ["AI Guardrails", "⚿"],
  ["Settings", "⚙"],
] as const;

export function Sidebar({
  page,
  collapsed,
  mobileOpen,
  onMobileClose,
  onToggle,
  onNavigate,
}: {
  page: string;
  collapsed: boolean;
  mobileOpen: boolean;
  onMobileClose: () => void;
  onToggle: () => void;
  onNavigate: (page: string) => void;
}) {
  const sidebarRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!mobileOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    sidebarRef.current
      ?.querySelector<HTMLButtonElement>(".mobile-nav-close")
      ?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onMobileClose();
      if (event.key !== "Tab" || !sidebarRef.current) return;
      const controls = Array.from(
        sidebarRef.current.querySelectorAll<HTMLButtonElement>(
          "button:not([disabled])",
        ),
      );
      const first = controls[0];
      const last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [mobileOpen, onMobileClose]);
  return (
    <aside
      ref={sidebarRef}
      className={`sidebar ${mobileOpen ? "mobile-open" : ""}`}
      aria-label="Workspace navigation"
      role={mobileOpen ? "dialog" : undefined}
      aria-modal={mobileOpen ? "true" : undefined}
    >
      <div className="brand">
        <div className="brandmark">
          <span />
        </div>
        <b>
          Secure<span>Hub</span>
        </b>
        <small>See risk. Secure faster.</small>
        <button
          className="navtoggle"
          aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
          onClick={onToggle}
        >
          {collapsed ? "›" : "‹"}
        </button>
        <button
          className="mobile-nav-close"
          aria-label="Close navigation"
          onClick={onMobileClose}
        >
          ×
        </button>
      </div>
      <nav aria-label="Main navigation">
        {NAVIGATION.map(([name, icon]) => (
          <Fragment key={name}>
            {name === "Projects" && (
              <small className="sidegroup">PROJECTS & SOURCES</small>
            )}
            {name === "Scans" && (
              <small className="sidegroup">OPERATIONS</small>
            )}
            {name === "Insights" && (
              <small className="sidegroup">INTELLIGENCE</small>
            )}
            {name === "Policies" && (
              <small className="sidegroup">GOVERNANCE</small>
            )}
            {name === "Settings" && (
              <small className="sidegroup">ADMINISTRATION</small>
            )}
            <button
              className={page === name ? "active" : ""}
              onClick={() => onNavigate(name)}
              aria-label={name}
              aria-current={page === name ? "page" : undefined}
            >
              <span className="ico" aria-hidden="true">
                {icon}
              </span>
              {name}
            </button>
          </Fragment>
        ))}
      </nav>
    </aside>
  );
}
