import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TopBar } from "../../src/layout/TopBar";
import type { Project } from "../../src/types/domain";

function renderTopBar(projects: Project[]) {
  return render(
    <TopBar
      page="Project"
      projectTab="Overview"
      projectName="Alpha"
      projects={projects}
      projectId="project-1"
      onChooseProject={vi.fn()}
      onOpenNavigation={vi.fn()}
      accountName="Owner"
      accountEmail="owner@example.test"
      live={false}
      search=""
      searchOpen={false}
      searchResults={[]}
      notifications={[]}
      notificationsOpen={false}
      onSearchChange={vi.fn()}
      onSearchOpen={vi.fn()}
      onSearchClose={vi.fn()}
      onSearchSelect={vi.fn()}
      onToggleNotifications={vi.fn()}
      onReadAllNotifications={vi.fn()}
      onNotificationSelect={vi.fn()}
      onChangePassword={vi.fn()}
      onSignOut={vi.fn()}
    />,
  );
}

it("renders the project switch before the project list arrives, so the bar does not shift", () => {
  renderTopBar([]);
  const select = screen.getByRole("combobox", { name: "Active project" });
  expect(select).toBeDisabled();
  expect(select).toHaveDisplayValue("Alpha");
});

it("enables the project switch once projects load", () => {
  renderTopBar([{ id: "project-1", name: "Alpha", role: "OWNER" }]);
  const select = screen.getByRole("combobox", { name: "Active project" });
  expect(select).toBeEnabled();
  expect(select).toHaveValue("project-1");
});
