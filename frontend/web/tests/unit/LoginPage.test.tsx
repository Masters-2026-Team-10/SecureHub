import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { clearCsrfToken } from "../../src/api/client";
import { LoginPage } from "../../src/auth/LoginPage";

const signUpMocks = vi.hoisted(() => ({
  signUp: vi.fn(),
  confirmSignUp: vi.fn(),
  resendSignUpCode: vi.fn(),
}));

const ssoMocks = vi.hoisted(() => ({
  organizationSignIn: vi.fn(),
}));

// LoginPage reads its flags from authenticationApi.configuration(), which derives
// passwordReset/signUp from build-time env. Tests serve the workspace config here
// instead, so the env gate itself stays covered by cognito.test.ts.
const configMocks = vi.hoisted(() => ({
  configuration: vi.fn(),
  passthrough: null as null | (() => Promise<unknown>),
}));

vi.mock("../../src/api/endpoints/authentication", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../src/api/endpoints/authentication")
    >();
  configMocks.passthrough = actual.authenticationApi.configuration;
  configMocks.configuration.mockImplementation(() =>
    configMocks.passthrough!(),
  );
  return {
    ...actual,
    authenticationApi: {
      ...actual.authenticationApi,
      configuration: configMocks.configuration,
      signUp: signUpMocks.signUp,
      confirmSignUp: signUpMocks.confirmSignUp,
      resendSignUpCode: signUpMocks.resendSignUpCode,
      organizationSignIn: ssoMocks.organizationSignIn,
    },
  };
});

afterEach(() => {
  clearCsrfToken();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  configMocks.configuration.mockImplementation(() =>
    configMocks.passthrough!(),
  );
});

it("shows an accessible loader while authentication is pending", async () => {
  let finishLogin: ((response: Response) => void) | undefined;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).endsWith("/config")) {
      return new Response(JSON.stringify({ provider: "database" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (String(input).endsWith("/csrf-token")) {
      return new Response(JSON.stringify({ csrfToken: "csrf-proof" }), {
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
          : url.endsWith("/csrf-token")
            ? { csrfToken: "csrf-proof" }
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
  expect(requests).toContain("/api/v1/auth/csrf-token");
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
  const config = responses["/v1/auth/config"];
  if (config !== undefined) {
    configMocks.configuration.mockImplementation(async () => {
      calls.push({ path: "/v1/auth/config", body: undefined });
      return typeof config === "function" ? config(undefined) : config;
    });
  }
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = String(input).replace("/api", "");
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ path, body });
    const answer =
      path === "/v1/auth/csrf-token"
        ? { csrfToken: "csrf-proof" }
        : responses[path];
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

it("keeps organization sign-in hidden until the workspace enables it", async () => {
  fakeAuthApi({ "/v1/auth/config": { provider: "cognito" } });
  render(<LoginPage onLogin={vi.fn()} />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled(),
  );
  expect(
    screen.queryByRole("button", { name: "Continue with your organization" }),
  ).not.toBeInTheDocument();
});

it("starts Google sign-in from the organization button", async () => {
  for (const [key, value] of Object.entries({
    VITE_COGNITO_FORCE_TEST: "true",
    VITE_COGNITO_USER_POOL_ID: "ap-southeast-2_TestPool",
    VITE_COGNITO_USER_POOL_CLIENT_ID: "test-client-id",
    VITE_COGNITO_GOOGLE_LOGIN: "true",
  }))
    vi.stubEnv(key, value);
  fakeAuthApi({ "/v1/auth/config": { provider: "cognito" } });
  render(<LoginPage onLogin={vi.fn()} />);

  await userEvent.click(
    await screen.findByRole("button", {
      name: "Continue with your organization",
    }),
  );

  await waitFor(() => expect(ssoMocks.organizationSignIn).toHaveBeenCalled());
  // Still on the sign-in step: the real call leaves the page for Cognito.
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
});

it("shows a failed organization sign-in as an error, not a success", async () => {
  fakeAuthApi({ "/v1/auth/config": { provider: "cognito" } });
  render(
    <LoginPage
      onLogin={vi.fn()}
      notice="Organization sign-in was cancelled."
    />,
  );
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Organization sign-in was cancelled.");
  expect(alert).toHaveClass("alert", "danger");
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
  expect(
    calls.find((call) => call.path === "/v1/auth/challenge")?.body,
  ).toEqual({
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

it("enrols an authenticator app during multi-factor setup", async () => {
  const calls = fakeAuthApi({
    "/v1/auth/config": { provider: "cognito" },
    "/v1/auth/login": {
      challenge: "MFA_SETUP",
      setupUri:
        "otpauth://totp/SecureHub:owner@demo.local?secret=JBSWY3DPEHPK3PXP&issuer=SecureHub",
    },
    "/v1/auth/challenge": SESSION,
  });
  const onLogin = vi.fn();
  render(<LoginPage onLogin={onLogin} />);
  await signIn();
  await screen.findByRole("heading", {
    name: "Set up multi-factor authentication",
  });
  expect(screen.getByText(/JBSWY3DPEHPK3PXP/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Verification code"), "123456");
  await userEvent.click(
    screen.getByRole("button", { name: "Verify and sign in" }),
  );
  await waitFor(() => expect(onLogin).toHaveBeenCalledOnce());
  expect(
    calls.find((call) => call.path === "/v1/auth/challenge")?.body,
  ).toEqual({
    challenge: "MFA_SETUP",
    code: "123456",
  });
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

async function openSignUp() {
  await userEvent.click(
    await screen.findByRole("button", { name: /create an account/i }),
  );
  await userEvent.type(screen.getByLabelText("Full name"), "Alice Example");
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "alice@example.com",
  );
  await userEvent.type(screen.getByLabelText("Password"), "Secret123!");
  await userEvent.type(screen.getByLabelText("Confirm password"), "Secret123!");
}

it("offers account creation when the workspace allows self sign-up", async () => {
  fakeAuthApi({ "/v1/auth/config": { provider: "cognito", signUp: true } });
  render(<LoginPage onLogin={vi.fn()} />);
  expect(
    await screen.findByRole("button", { name: /create an account/i }),
  ).toBeEnabled();
});

it("keeps database workspaces invite-only", async () => {
  fakeAuthApi({ "/v1/auth/config": { provider: "database" } });
  render(<LoginPage onLogin={vi.fn()} />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled(),
  );
  expect(
    screen.queryByRole("button", { name: /create an account/i }),
  ).not.toBeInTheDocument();
});

it("registers, confirms with an emailed code, and signs in", async () => {
  fakeAuthApi({ "/v1/auth/config": { provider: "cognito", signUp: true } });
  signUpMocks.signUp.mockResolvedValue({
    kind: "confirmation",
    destination: "a***@example.com",
  });
  signUpMocks.confirmSignUp.mockResolvedValue({
    kind: "session",
    session: SESSION,
  });
  const onLogin = vi.fn();
  render(<LoginPage onLogin={onLogin} />);

  await openSignUp();
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect(
    await screen.findByRole("heading", { name: "Confirm your email" }),
  ).toHaveFocus();
  expect(
    screen.getByText(/Enter the code we sent to a\*\*\*@example\.com/),
  ).toBeInTheDocument();
  expect(signUpMocks.signUp).toHaveBeenCalledWith(
    "alice@example.com",
    "Secret123!",
    "Alice Example",
  );

  await userEvent.type(screen.getByLabelText("Verification code"), "123456");
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm and sign in" }),
  );
  await waitFor(() => expect(onLogin).toHaveBeenCalledOnce());
  expect(signUpMocks.confirmSignUp).toHaveBeenCalledWith(
    "alice@example.com",
    "123456",
    "Secret123!",
  );
});

it("resends the sign-up confirmation code", async () => {
  fakeAuthApi({ "/v1/auth/config": { provider: "cognito", signUp: true } });
  signUpMocks.signUp.mockResolvedValue({
    kind: "confirmation",
    destination: "a***@example.com",
  });
  signUpMocks.resendSignUpCode.mockResolvedValue(undefined);
  render(<LoginPage onLogin={vi.fn()} />);

  await openSignUp();
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));
  await screen.findByRole("heading", { name: "Confirm your email" });
  await userEvent.click(
    screen.getByRole("button", { name: "Send a new code" }),
  );

  expect(
    await screen.findByText("A new code is on its way."),
  ).toBeInTheDocument();
  expect(signUpMocks.resendSignUpCode).toHaveBeenCalledWith(
    "alice@example.com",
  );
});

it("rejects mismatched sign-up passwords before asking the workspace", async () => {
  fakeAuthApi({ "/v1/auth/config": { provider: "cognito", signUp: true } });
  render(<LoginPage onLogin={vi.fn()} />);

  await openSignUp();
  await userEvent.clear(screen.getByLabelText("Confirm password"));
  await userEvent.type(
    screen.getByLabelText("Confirm password"),
    "Secret123!!",
  );
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect(screen.getByText("The passwords do not match.")).toBeInTheDocument();
  expect(signUpMocks.signUp).not.toHaveBeenCalled();
});
