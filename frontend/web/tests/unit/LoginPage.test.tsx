import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { LoginPage } from "../../src/auth/LoginPage";

afterEach(() => vi.restoreAllMocks());

it("signs in through the cookie based API without saving a browser token", async () => {
  const requests: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    requests.push(url);
    return new Response(
      JSON.stringify(
        url.endsWith("/config")
          ? { provider: "database" }
          : {
              user: {
                id: "1",
                email: "owner@demo.local",
                displayName: "Owner",
              },
              expiresAt: "tomorrow",
            },
      ),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });
  const onLogin = vi.fn();
  render(<LoginPage onLogin={onLogin} />);
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "owner@demo.local",
  );
  await userEvent.type(screen.getByLabelText("Password"), "test-password");
  await userEvent.click(screen.getByRole("button", { name: /Sign in →/ }));
  await waitFor(() => expect(onLogin).toHaveBeenCalledOnce());
  expect(requests).toContain("/api/v1/auth/login");
  expect(localStorage.getItem("authToken")).toBeNull();
});
