import type { ReactNode } from "react";
export function AppShell({
  collapsed,
  sidebar,
  children,
}: {
  collapsed: boolean;
  sidebar: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`shell ${collapsed ? "navcollapsed" : ""}`}>
      {sidebar}
      <div className="workspace">{children}</div>
    </div>
  );
}
