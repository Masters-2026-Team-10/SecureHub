import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ScanProfileForm } from "../../src/features/scans/ScanProfileForm";
import { emptyDraft } from "../../src/features/scans/scanSetup";

const dastType = {
  id: "DAST",
  label: "Website scanning",
  description: "Website",
  targetKind: "url" as const,
  configured: true,
};

it("requires website authorization before saving a DAST profile", async () => {
  const onChange = vi.fn();
  const onSave = vi.fn();
  const draft = {
    ...emptyDraft("DAST"),
    name: "Customer portal",
    target_url: "https://example.com",
  };
  const view = render(
    <ScanProfileForm
      draft={draft}
      type={dastType}
      repositories={[]}
      disabled={false}
      saving={false}
      onChange={onChange}
      onSave={onSave}
    />,
  );
  expect(screen.queryByText("1")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Save scan configuration" }),
  ).toBeEnabled();
  await userEvent.click(screen.getByRole("checkbox"));
  expect(onChange).toHaveBeenCalledWith({
    ...draft,
    authorization_confirmed: true,
  });
  view.rerender(
    <ScanProfileForm
      draft={{ ...draft, authorization_confirmed: true }}
      type={dastType}
      repositories={[]}
      disabled={false}
      saving={false}
      onChange={onChange}
      onSave={onSave}
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Save scan configuration" }),
  );
  expect(onSave).toHaveBeenCalledOnce();
});

it("keeps SAST fields on the code form and does not offer a repository picker", () => {
  render(
    <ScanProfileForm
      draft={emptyDraft("SAST")}
      type={{
        id: "SAST",
        label: "Code scanning",
        description: "Git",
        targetKind: "repository",
        configured: true,
      }}
      repositories={[]}
      disabled={false}
      saving={false}
      onChange={vi.fn()}
      onSave={vi.fn()}
    />,
  );
  expect(
    screen.getByLabelText("Public GitHub repository URL"),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Default branch")).toHaveValue("main");
  expect(
    screen.queryByRole("combobox", { name: /repository/i }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText(/Connect repositories under Sources/i),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText("Configuration name")).toBeInTheDocument();
  expect(
    screen.getByText("Name shown for this saved scan configuration."),
  ).toBeInTheDocument();
});
