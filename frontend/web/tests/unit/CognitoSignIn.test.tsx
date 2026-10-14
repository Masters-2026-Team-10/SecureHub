import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Cognito mode (PR #13): the pool is configured, so sign-in goes through Amplify.
const cognitoApi = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
  confirmTOTP: vi.fn(),
}));
vi.mock("../../src/config/cognito", () => ({
  cognitoEnabled: true,
  cognitoConfig: { userPoolId: "pool", userPoolClientId: "client" },
  loadCognitoApi: async () => cognitoApi,
}));
vi.mock("../../src/api/endpoints/cognitoAuthentication", () => ({
  cognitoAuthenticationApi: cognitoApi,
}));

import { LoginPage } from "../../src/auth/LoginPage";
import { RegisterPage } from "../../src/auth/RegisterPage";

const session = {
  user: { id: "1", email: "dev@example.com", displayName: "Dev" },
  expiresAt: "2026-10-15T00:00:00.000Z",
};

beforeEach(() => {
  vi.spyOn(globalThis, "fetch");
});
afterEach(() => {
  vi.restoreAllMocks();
  Object.values(cognitoApi).forEach((mock) => mock.mockReset());
});

async function signIn() {
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "dev@example.com",
  );
  await userEvent.type(screen.getByLabelText("Password"), "a-long-password");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

it("signs in through Cognito without calling the backend login", async () => {
  cognitoApi.login.mockResolvedValue({ status: "signedIn", session });
  const onLogin = vi.fn();
  render(
    <MemoryRouter>
      <LoginPage onLogin={onLogin} />
    </MemoryRouter>,
  );
  await signIn();
  await waitFor(() => expect(onLogin).toHaveBeenCalledWith(session));
  expect(cognitoApi.login).toHaveBeenCalledWith(
    "dev@example.com",
    "a-long-password",
  );
  expect(globalThis.fetch).not.toHaveBeenCalled();
  expect(
    screen.getByRole("button", { name: "Create one" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Forgot password/ }),
  ).not.toBeInTheDocument();
});

it("hands an authenticator code step to the app instead of signing in", async () => {
  cognitoApi.login.mockResolvedValue({ status: "totpCode" });
  const onLogin = vi.fn();
  const onCognitoStep = vi.fn();
  render(
    <MemoryRouter>
      <LoginPage onLogin={onLogin} onCognitoStep={onCognitoStep} />
    </MemoryRouter>,
  );
  await signIn();
  await waitFor(() =>
    expect(onCognitoStep).toHaveBeenCalledWith({ status: "totpCode" }),
  );
  expect(onLogin).not.toHaveBeenCalled();
});

it("rejects mismatched passwords before registering", async () => {
  const onRegistered = vi.fn();
  render(
    <MemoryRouter>
      <RegisterPage onRegistered={onRegistered} />
    </MemoryRouter>,
  );
  await userEvent.type(screen.getByLabelText("Name"), "Dev");
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "dev@example.com",
  );
  await userEvent.type(screen.getByLabelText("Password"), "a-long-password");
  await userEvent.type(
    screen.getByLabelText("Confirm password"),
    "a-different-one",
  );
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Passwords do not match.",
  );
  expect(cognitoApi.register).not.toHaveBeenCalled();

  await userEvent.clear(screen.getByLabelText("Confirm password"));
  await userEvent.type(
    screen.getByLabelText("Confirm password"),
    "a-long-password",
  );
  cognitoApi.register.mockResolvedValue(undefined);
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() =>
    expect(onRegistered).toHaveBeenCalledWith("dev@example.com"),
  );
  expect(cognitoApi.register).toHaveBeenCalledWith(
    "dev@example.com",
    "a-long-password",
    "Dev",
  );
});
