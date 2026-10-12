import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { LoginPage } from "../../src/auth/LoginPage";

afterEach(() => vi.restoreAllMocks());

it("shows an accessible loader while authentication is pending", async () => {
  let finishLogin: ((response: Response) => void) | undefined;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).endsWith("/config")) {
      return new Response(JSON.stringify({ provider: "database" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Promise<Response>((resolve) => {
      finishLogin = resolve;
    });
  });
  const onLogin = vi.fn();
  render(<LoginPage onLogin={onLogin} />);
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "owner@demo.local",
  );
  await userEvent.type(screen.getByLabelText("Password"), "test-password");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(screen.getByRole("button", { name: /Signing in/ })).toBeDisabled();
  expect(
    screen.getByRole("status", { name: /Opening your security workspace/ }),
  ).toBeInTheDocument();

  finishLogin?.(
    new Response(
      JSON.stringify({
        user: { id: "1", email: "owner@demo.local", displayName: "Owner" },
        expiresAt: "tomorrow",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
  await waitFor(() => expect(onLogin).toHaveBeenCalledOnce());
});

it("states the product purpose without putting evidence in the URL", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ provider: "database" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  render(<LoginPage onLogin={vi.fn()} />);
  expect(
    screen.getByRole("heading", {
      name: "Unified Hub For Modern Security",
    }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Email address")).toBeEnabled();
  expect(document.body.textContent).not.toMatch(/stay in the URL/i);
});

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
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await waitFor(() => expect(onLogin).toHaveBeenCalledOnce());
  expect(requests).toContain("/api/v1/auth/login");
  expect(localStorage.getItem("authToken")).toBeNull();
});
