import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ScanProfileForm } from "../../src/features/scans/ScanProfileForm";
import type { ScanProfileInput } from "../../src/features/scans/scan.types";

const form: ScanProfileInput = {
  scan_type: "DAST",
  name: "Customer portal",
  repository_id: "",
  target_url: "https://example.com",
  frequency: "MANUAL",
  schedule_hour: 2,
  schedule_day: 1,
  enabled: true,
  authorization_confirmed: false,
};

it("requires website authorization before saving a DAST profile", async () => {
  const onChange = vi.fn();
  const onSave = vi.fn();
  const type = {
    id: "DAST",
    label: "Website scanning",
    description: "Website",
    targetKind: "url" as const,
    configured: true,
  };
  const view = render(
    <ScanProfileForm
      form={form}
      type={type}
      repositories={[]}
      editing={false}
      disabled={false}
      message=""
      onChange={onChange}
      onSave={onSave}
      onCancel={() => {}}
    />,
  );
  expect(
    screen.getByRole("button", { name: "Add scan configuration" }),
  ).toBeDisabled();
  await userEvent.click(screen.getByRole("checkbox"));
  expect(onChange).toHaveBeenCalledWith({
    ...form,
    authorization_confirmed: true,
  });
  view.rerender(
    <ScanProfileForm
      form={{ ...form, authorization_confirmed: true }}
      type={type}
      repositories={[]}
      editing={false}
      disabled={false}
      message=""
      onChange={onChange}
      onSave={onSave}
      onCancel={() => {}}
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Add scan configuration" }),
  );
  expect(onSave).toHaveBeenCalledOnce();
});
