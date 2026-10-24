import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { FrequencyEditor } from "../../src/features/scans/FrequencyEditor";
import type { ScanProfile } from "../../src/features/scans/scan.types";

const profile: ScanProfile = {
  id: "prof-1",
  scanType: "SAST",
  name: "Example",
  repositoryId: "repo-1",
  frequency: "DAILY",
  enabled: false,
  scheduleHour: 3,
  scheduleDay: 2,
  authorizationConfirmed: false,
  nextRunAt: null,
};

it("prefills the schedule and preserves paused state on save", async () => {
  const onSave = vi.fn();
  const onClose = vi.fn();
  render(
    <FrequencyEditor
      profile={profile}
      sourceLabel="https://github.com/org/example.git"
      readOnly={false}
      saving={false}
      error=""
      onClose={onClose}
      onSave={onSave}
    />,
  );
  expect(
    screen.getByRole("dialog", { name: "Edit frequency" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Frequency")).toHaveValue("DAILY");
  expect(screen.getByLabelText("Run hour (UTC)")).toHaveValue(3);
  await userEvent.selectOptions(screen.getByLabelText("Frequency"), "WEEKLY");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({
      scan_type: "SAST",
      name: "Example",
      repository_id: "repo-1",
      frequency: "WEEKLY",
      schedule_hour: 3,
      enabled: false,
      authorization_confirmed: false,
    }),
  );
});

it("cancels without saving and hides mutate actions for viewers", async () => {
  const onSave = vi.fn();
  const onClose = vi.fn();
  render(
    <FrequencyEditor
      profile={profile}
      sourceLabel="example"
      readOnly
      saving={false}
      error=""
      onClose={onClose}
      onSave={onSave}
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Save changes" }),
  ).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onClose).toHaveBeenCalledOnce();
  expect(onSave).not.toHaveBeenCalled();
});
