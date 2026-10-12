import { useEffect, useRef } from "react";
import {
  BookOpen,
  FolderKanban,
  LayoutDashboard,
  PanelLeft,
  Plug,
  Scale,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";

const GROUPS = [
  {
    id: "project",
    label: "Selected project",
    items: [
      ["Overview", LayoutDashboard],
      ["Scans", Shield],
      ["Findings", ShieldAlert],
    ] as const,
  },
  {
    id: "workspace",
    label: "Workspace",
    items: [["Projects", FolderKanban]] as const,
  },
  {
    id: "governance",
    label: "Governance",
    items: [
      ["Policies", Scale],
      ["Integrations", Plug],
    ] as const,
  },
  {
    id: "intelligence",
    label: "Intelligence",
    items: [
      ["Knowledge Base", BookOpen],
      ["AI Assistant", Sparkles],
      ["AI Guardrails", ShieldCheck],
    ] as const,
  },
  {
    id: "admin",
    label: "Administration",
    items: [["Settings", Settings]] as const,
  },
] as const;

export function Sidebar({
  page,
  projectName,
  collapsed,
  mobileOpen,
  onMobileClose,
  onToggle,
  onNavigate,
}: {
  page: string;
  projectName?: string;
  collapsed: boolean;
  mobileOpen: boolean;
  onMobileClose: () => void;
  onToggle: () => void;
  onNavigate: (page: string) => void;
}) {
  const sidebarRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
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
      const visibleControls = controls.filter(
        (control) => !control.classList.contains("navtoggle"),
      );
      const first = visibleControls[0];
      const last = visibleControls.at(-1);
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
      document.body.style.overflow = previousOverflow;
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
        <div className="brand-lockup">
          <BrandLogo variant="lockup" height={32} />
          <BrandLogo variant="mark" height={28} loading="lazy" />
        </div>
        <button
          className="navtoggle iconbutton ghost"
          aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
          aria-expanded={!collapsed}
          aria-controls="workspace-nav"
          onClick={onToggle}
        >
          <PanelLeft size={16} />
        </button>
        <button
          className="mobile-nav-close iconbutton ghost"
          aria-label="Close navigation"
          onClick={onMobileClose}
        >
          <X size={16} />
        </button>
      </div>
      <nav id="workspace-nav" aria-label="Main navigation">
        {GROUPS.map((group) => (
          <div className="navgroup" key={group.id}>
            <small className="sidegroup">
              {group.id === "project" && projectName
                ? projectName
                : group.label}
            </small>
            {group.items.map(([name, Icon]) => (
              <button
                key={name}
                className={page === name ? "active" : ""}
                onClick={() => onNavigate(name)}
                aria-label={name}
                aria-current={page === name ? "page" : undefined}
              >
                <Icon size={20} aria-hidden="true" />
                <span className="navlabel">{name}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
