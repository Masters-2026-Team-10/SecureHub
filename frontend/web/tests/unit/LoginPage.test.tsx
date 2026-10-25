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

const SESSION = {
  user: { id: "1", email: "owner@demo.local", displayName: "Owner" },
  expiresAt: "tomorrow",
};

/** Answers each auth endpoint from a map and records request bodies. */
function fakeAuthApi(
  responses: Record<string, unknown | ((body: unknown) => unknown)>,
) {
  const calls: { path: string; body: unknown }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = String(input).replace("/api", "");
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ path, body });
    const answer = responses[path];
    const value = typeof answer === "function" ? answer(body) : answer;
    if (value === undefined) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(value), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  return calls;
}

async function signIn() {
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "owner@demo.local",
  );
  await userEvent.type(screen.getByLabelText("Password"), "test-password");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

it("accepts email and password for Cognito and hides reset unless offered", async () => {
  fakeAuthApi({ "/v1/auth/config": { provider: "cognito" } });
  render(<LoginPage onLogin={vi.fn()} />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled(),
  );
  expect(screen.queryByText(/sign-in is unavailable/)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Forgot password?" }),
  ).not.toBeInTheDocument();
});

it("disables the form for providers without password sign-in", async () => {
  fakeAuthApi({ "/v1/auth/config": { provider: "okta" } });
  render(<LoginPage onLogin={vi.fn()} />);
  expect(await screen.findByText(/okta authentication/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
});

it("asks for an authenticator code when sign-in returns an MFA challenge", async () => {
  const calls = fakeAuthApi({
    "/v1/auth/config": { provider: "cognito" },
    "/v1/auth/login": { challenge: "SOFTWARE_TOKEN_MFA" },
    "/v1/auth/challenge": SESSION,
  });
  const onLogin = vi.fn();
  render(<LoginPage onLogin={onLogin} />);
  await signIn();

  expect(
    await screen.findByRole("heading", { name: "Verify it's you" }),
  ).toHaveFocus();
  expect(screen.getByText(/authenticator app/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Verification code"), "12a3456");
  await userEvent.click(
    screen.getByRole("button", { name: "Verify and sign in" }),
  );

  await waitFor(() => expect(onLogin).toHaveBeenCalledWith(SESSION));
  expect(
    calls.find((call) => call.path === "/v1/auth/challenge")?.body,
  ).toEqual({ challenge: "SOFTWARE_TOKEN_MFA", code: "123456" });
});

it("names where an emailed code was sent", async () => {
  fakeAuthApi({
    "/v1/auth/config": { provider: "cognito" },
    "/v1/auth/login": {
      challenge: "EMAIL_OTP",
      destination: "o***@demo.local",
    },
  });
  render(<LoginPage onLogin={vi.fn()} />);
  await signIn();
  expect(
    await screen.findByText("Enter the code we sent to o***@demo.local."),
  ).toBeInTheDocument();
});

it("requires a matching new password on first sign-in", async () => {
  const calls = fakeAuthApi({
    "/v1/auth/config": { provider: "cognito" },
    "/v1/auth/login": { challenge: "NEW_PASSWORD_REQUIRED" },
    "/v1/auth/challenge": SESSION,
  });
  const onLogin = vi.fn();
  render(<LoginPage onLogin={onLogin} />);
  await signIn();

  await screen.findByRole("heading", { name: "Set a new password" });
  await userEvent.type(screen.getByLabelText("New password"), "new-password-1");
  await userEvent.type(
    screen.getByLabelText("Confirm new password"),
    "new-password-2",
  );
  const submit = screen.getByRole("button", {
    name: "Set password and sign in",
  });
  await userEvent.click(submit);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "The passwords do not match.",
  );
  expect(calls.some((call) => call.path === "/v1/auth/challenge")).toBe(false);

  await userEvent.clear(screen.getByLabelText("Confirm new password"));
  await userEvent.type(
    screen.getByLabelText("Confirm new password"),
    "new-password-1",
  );
  await userEvent.click(submit);
  await waitFor(() => expect(onLogin).toHaveBeenCalledWith(SESSION));
  expect(calls.at(-1)?.body).toEqual({
    challenge: "NEW_PASSWORD_REQUIRED",
    newPassword: "new-password-1",
  });
});

it("does not offer MFA enrolment it cannot perform", async () => {
  fakeAuthApi({
    "/v1/auth/config": { provider: "cognito" },
    "/v1/auth/login": { challenge: "MFA_SETUP" },
  });
  render(<LoginPage onLogin={vi.fn()} />);
  await signIn();
  await screen.findByRole("heading", {
    name: "Set up multi-factor authentication",
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Back to sign in" }),
  );
  expect(screen.getByRole("heading", { name: "Sign in" })).toHaveFocus();
  expect(screen.getByLabelText("Email address")).toHaveValue(
    "owner@demo.local",
  );
});

it("rejects a challenge it does not know", async () => {
  fakeAuthApi({
    "/v1/auth/config": { provider: "cognito" },
    "/v1/auth/login": { challenge: "CUSTOM_CHALLENGE" },
  });
  render(<LoginPage onLogin={vi.fn()} />);
  await signIn();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "SecureHub returned an invalid response.",
  );
});

it("resets a forgotten password with an emailed code", async () => {
  const calls = fakeAuthApi({
    "/v1/auth/config": { provider: "cognito", passwordReset: true },
  });
  render(<LoginPage onLogin={vi.fn()} />);
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "owner@demo.local",
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Forgot password?" }),
  );

  expect(
    screen.getByRole("heading", { name: "Reset your password" }),
  ).toHaveFocus();
  expect(screen.getByLabelText("Email address")).toHaveValue(
    "owner@demo.local",
  );
  await userEvent.click(screen.getByRole("button", { name: "Send code" }));

  await screen.findByRole("heading", { name: "Choose a new password" });
  await userEvent.type(screen.getByLabelText("Verification code"), "654321");
  await userEvent.type(screen.getByLabelText("New password"), "new-password-1");
  await userEvent.type(
    screen.getByLabelText("Confirm new password"),
    "new-password-1",
  );
  await userEvent.click(screen.getByRole("button", { name: "Reset password" }));

  expect(
    await screen.findByText(
      "Password updated. Sign in with your new password.",
    ),
  ).toBeInTheDocument();
  expect(calls.map((call) => call.path)).toEqual([
    "/v1/auth/config",
    "/v1/auth/password/forgot",
    "/v1/auth/password/reset",
  ]);
  expect(calls[2].body).toEqual({
    email: "owner@demo.local",
    code: "654321",
    newPassword: "new-password-1",
  });
});
