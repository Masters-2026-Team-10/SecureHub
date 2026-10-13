import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { Amplify } from "aws-amplify";

import App from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import { cognitoConfig } from "./config/cognito";

import "./styles/tokens.css";
import "./styles/global.css";
import "./styles/layout.css";
import "./styles/components.css";
import "./styles/responsive.css";
import "./styles/workspace.css";

const hasCognitoConfig = Boolean(
  cognitoConfig.userPoolId && cognitoConfig.userPoolClientId,
);

Amplify.configure(
  hasCognitoConfig
    ? {
        Auth: {
          Cognito: {
            userPoolId: cognitoConfig.userPoolId,
            userPoolClientId: cognitoConfig.userPoolClientId,
          },
        },
      }
    : {},
);

const root = document.getElementById("root");

if (!root) {
  throw new Error("SecureHub could not find the application root element.");
}

createRoot(root).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
