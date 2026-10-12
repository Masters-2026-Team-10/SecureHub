
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LoginPage } from "../../src/auth/LoginPage";
import {
  authenticationApi,
  type LoginResult,
} from "../../src/api/endpoints/authentication";

vi.mock("../../src/api/endpoints/authentication", () => ({
  authenticationApi: {
    configuration: vi.fn(),
    login: vi.fn(),
  },
}));

const signedInResult: LoginResult = {
  status: "signedIn",
  session: {
    user: {
      id: "1",
      email: "owner@demo.local",
      displayName: "Owner",
      provider: "cognito",
    },
    expiresAt: "tomorrow",
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.removeItem("authToken");

  vi.mocked(authenticationApi.configuration).mockResolvedValue({
    provider: "cognito",
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("shows an accessible loader while authentication is pending", async () => {
  let finishLogin!: (result: LoginResult) => void;

  vi.mocked(authenticationApi.login).mockImplementation(
    () =>
      new Promise<LoginResult>((resolve) => {
        finishLogin = resolve;
      }),
  );

  const onLogin = vi.fn();
  const user = userEvent.setup();

  render(<LoginPage onLogin={onLogin} />);

  await user.type(
    screen.getByLabelText("Email address"),
    "owner@demo.local",
  );
  await user.type(screen.getByLabelText("Password"), "test-password");
  await user.click(screen.getByRole("button", { name: /Sign in/ }));

  expect(
    screen.getByRole("button", { name: /Signing in/ }),
  ).toBeDisabled();

  expect(
    screen.getByRole("status", {
      name: /Opening your security workspace/,
    }),
  ).toBeInTheDocument();

  expect(authenticationApi.login).toHaveBeenCalledWith(
    "owner@demo.local",
    "test-password",
  );

  finishLogin(signedInResult);

  await waitFor(() => {
    expect(onLogin).toHaveBeenCalledOnce();
    expect(onLogin).toHaveBeenCalledWith(signedInResult);
  });
});

it("passes the Cognito login result to onLogin without storing a custom browser token", async () => {
  vi.mocked(authenticationApi.login).mockResolvedValue(signedInResult);

  const onLogin = vi.fn();
  const user = userEvent.setup();

  render(<LoginPage onLogin={onLogin} />);

  await user.type(
    screen.getByLabelText("Email address"),
    "owner@demo.local",
  );
  await user.type(screen.getByLabelText("Password"), "test-password");
  await user.click(screen.getByRole("button", { name: /Sign in/ }));

  await waitFor(() => {
    expect(onLogin).toHaveBeenCalledOnce();
    expect(onLogin).toHaveBeenCalledWith(signedInResult);
  });

  expect(authenticationApi.login).toHaveBeenCalledWith(
    "owner@demo.local",
    "test-password",
  );

  expect(localStorage.getItem("authToken")).toBeNull();
});
