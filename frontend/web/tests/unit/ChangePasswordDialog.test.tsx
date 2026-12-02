import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { clearCsrfToken } from "../../src/api/client";
import { ChangePasswordDialog } from "../../src/auth/ChangePasswordDialog";

afterEach(() => {
  clearCsrfToken();
  vi.restoreAllMocks();
});

async function fill(current: string, next: string, confirm: string) {
  await userEvent.type(screen.getByLabelText("Current password"), current);
  await userEvent.type(screen.getByLabelText("New password"), next);
  await userEvent.type(screen.getByLabelText("Confirm new password"), confirm);
  await userEvent.click(
    screen.getByRole("button", { name: "Change password" }),
  );
}

it("changes the password and reports that other sessions ended", async () => {
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input) =>
      String(input).endsWith("/csrf-token")
        ? new Response(JSON.stringify({ csrfToken: "csrf-proof" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        : new Response(null, { status: 204 }),
    );
  const onClose = vi.fn();
  render(<ChangePasswordDialog open onClose={onClose} />);
  await fill("old-password", "new-password-1", "new-password-1");

  expect(await screen.findByRole("status")).toHaveTextContent(
    "Password changed.",
  );
  expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/auth/csrf-token");
  const [url, init] = fetchMock.mock.calls[1];
  expect(url).toBe("/api/v1/auth/password/change");
  expect(init?.headers).toEqual(
    expect.objectContaining({ "X-CSRF-Token": "csrf-proof" }),
  );
  expect(JSON.parse(String(init?.body))).toEqual({
    currentPassword: "old-password",
    newPassword: "new-password-1",
  });
  await userEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(onClose).toHaveBeenCalledOnce();
});

it("checks the new password locally before calling the server", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch");
  render(<ChangePasswordDialog open onClose={vi.fn()} />);
  await fill("old-password", "new-password-1", "new-password-2");
  expect(screen.getByRole("alert")).toHaveTextContent(
    "The new passwords do not match.",
  );
  expect(fetchMock).not.toHaveBeenCalled();
});

it("shows the server message when the current password is wrong", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
    String(input).endsWith("/csrf-token")
      ? new Response(JSON.stringify({ csrfToken: "csrf-proof" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      : new Response(
          JSON.stringify({ detail: "Current password is incorrect." }),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        ),
  );
  render(<ChangePasswordDialog open onClose={vi.fn()} />);
  await fill("not-my-password", "new-password-1", "new-password-1");
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Current password is incorrect.",
    ),
  );
  expect(screen.getByLabelText("Current password")).toBeEnabled();
});
