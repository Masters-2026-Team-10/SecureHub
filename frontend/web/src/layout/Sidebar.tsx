import { Fragment } from "react";

const NAVIGATION = [
  ["Dashboard", "⌂"],
  ["Projects", "▣"],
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
  onToggle,
  onNavigate,
}: {
  page: string;
  collapsed: boolean;
  onToggle: () => void;
  onNavigate: (page: string) => void;
}) {
  return (
    <aside className="sidebar">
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
      </div>
      <nav aria-label="Main navigation">
        {NAVIGATION.map(([name, icon]) => (
          <Fragment key={name}>
            {name === "Insights" && (
              <small className="sidegroup">INTELLIGENCE</small>
            )}
            {name === "AI Guardrails" && (
              <small className="sidegroup">GOVERNANCE</small>
            )}
            <button
              className={page === name ? "active" : ""}
              onClick={() => onNavigate(name)}
            >
              <span className="ico">{icon}</span>
              {name}
            </button>
          </Fragment>
        ))}
      </nav>
      <div className="sidefoot">
        <button>
          <span className="ico">?</span>Help & support
        </button>
      </div>
    </aside>
  );
}
