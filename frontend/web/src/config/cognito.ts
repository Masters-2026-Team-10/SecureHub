export const cognitoConfig = {
  userPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID as string | undefined,
  userPoolClientId: import.meta.env.VITE_COGNITO_USER_POOL_CLIENT_ID as
    string | undefined,
};

/** Cognito sign-in (PR #13) is used only when both pool values are set at build time. */
export const cognitoEnabled = Boolean(
  cognitoConfig.userPoolId && cognitoConfig.userPoolClientId,
);

/** Loads Amplify and the Cognito API on demand, keeping it out of the initial bundle. */
export const loadCognitoApi = () =>
  import("../api/endpoints/cognitoAuthentication").then(
    (module) => module.cognitoAuthenticationApi,
  );
