import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";

import App from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import { ToastProvider } from "./components/Toaster";
import { scheduleTelemetry } from "./observability/scheduleTelemetry";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/components.css";
import "./styles/pages.css";

// SecureHub ships one light theme; clear the retired theme preference.
try {
  localStorage.removeItem("theme");
} catch {
  // Storage can be unavailable (private mode); nothing to clear then.
}

const root = document.getElementById("root");

if (!root) {
  throw new Error("SecureHub could not find the application root element.");
}

createRoot(root).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);

scheduleTelemetry();
