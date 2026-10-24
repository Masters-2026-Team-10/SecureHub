import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import {
  IntegrationPage,
  type Integration,
} from "../../src/features/settings/IntegrationsPage";
import type { ProjectRole, ServiceHealth } from "../../src/types/domain";

const ownerRole: ProjectRole = "OWNER";
const editorRole: ProjectRole = "EDITOR";

const integrations: Integration[] = [
  {
    id: "github",
    name: "GitHub App",
    mode: "live",
    status: "not_configured",
    configured: false,
  },
  {
    id: "ai",
    name: "AI provider (Ollama)",
    mode: "ollama",
    status: "up",
    configured: true,
  },
  {
    id: "telegram",
    name: "Telegram bot",
    mode: "live",
    status: "down",
    configured: false,
  },
  {
    id: "storage",
    name: "S3-compatible evidence (MinIO)",
    mode: "local",
    status: "not_running",
    configured: false,
    optional: true,
  },
];

const health: ServiceHealth = {
  visible: true,
  checkedAt: "2026-10-24T05:00:00Z",
  services: [
    {
      id: "scans",
      name: "Scans",
      group: "Application",
      optional: false,
      status: "up",
      detail: "OK",
      latencyMs: 4,
    },
    {
      id: "findings",
      name: "Findings",
      group: "Application",
      optional: false,
      status: "down",
      detail: "Not responding",
      latencyMs: 2000,
    },
    {
      id: "redis",
      name: "Redis",
      group: "Infrastructure",
      optional: true,
      status: "not_running",
      detail: "Not running (optional)",
      latencyMs: 1,
    },
  ],
};

function renderPage(role: ProjectRole, pageHealth: ServiceHealth = health) {
  const onCheckHealth = vi.fn().mockResolvedValue(undefined);
  render(
    <IntegrationPage
      items={integrations}
      role={role}
      health={pageHealth}
      onCheckHealth={onCheckHealth}
      onManage={vi.fn()}
    />,
  );
  return onCheckHealth;
}

function row(list: HTMLElement, name: string) {
  return within(list).getByText(name).closest("li") as HTMLElement;
}

it("lists integrations as rows with live status and no Microsoft OIDC", async () => {
  const { container } = render(
    <IntegrationPage items={integrations} onManage={vi.fn()} />,
  );
  expect(container.querySelector(".card.integration")).toBeNull();
  const list = screen
    .getByRole("heading", { name: "Integrations", level: 2 })
    .closest("section") as HTMLElement;
  expect(within(list).getAllByRole("listitem")).toHaveLength(4);
  expect(within(list).queryByText(/Microsoft/)).not.toBeInTheDocument();
  expect(row(list, "AI provider (Ollama)")).toHaveTextContent("Connected");
  expect(row(list, "Telegram bot")).toHaveTextContent("Down");
  const storage = row(list, "S3-compatible evidence (MinIO)");
  expect(storage).toHaveTextContent("(optional)");
  expect(storage).toHaveTextContent("Not running");

  await userEvent.click(
    within(storage).getByRole("button", {
      name: "Setup instructions: S3-compatible evidence (MinIO)",
    }),
  );
  expect(
    screen.getByText("Not running. This integration is optional."),
  ).toBeInTheDocument();
});

it("shows platform health rows to the project Owner without repeating integrations", async () => {
  const onCheckHealth = renderPage(ownerRole);
  const card = screen
    .getByRole("heading", { name: "Service health" })
    .closest("section") as HTMLElement;
  expect(within(card).getByText("1 service(s) down: Findings.")).toBeVisible();
  for (const group of ["Application", "Infrastructure"]) {
    expect(
      within(card).getByRole("heading", { name: group }),
    ).toBeInTheDocument();
  }
  for (const integration of ["Telegram", "Ollama", "MinIO"]) {
    expect(within(card).queryByText(new RegExp(integration))).toBeNull();
  }
  expect(row(card, "Redis")).toHaveTextContent("Not running");

  await userEvent.click(
    within(card).getByRole("button", { name: "Check service health again" }),
  );
  expect(onCheckHealth).toHaveBeenCalledOnce();
});

it("does not show service health to Editors", () => {
  renderPage(editorRole);
  expect(
    screen.queryByRole("heading", { name: "Service health" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Integrations", level: 2 }),
  ).toBeInTheDocument();
});

it("does not show service health when the API refused it", () => {
  renderPage(ownerRole, { visible: false, checkedAt: null, services: [] });
  expect(
    screen.queryByRole("heading", { name: "Service health" }),
  ).not.toBeInTheDocument();
});
