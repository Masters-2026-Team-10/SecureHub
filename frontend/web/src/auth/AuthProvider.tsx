import { createContext, useEffect, useState, type ReactNode } from "react";
import { clearCsrfToken } from "../api/client";
import { authenticationApi } from "../api/endpoints/authentication";
import type { LoginSession } from "../types/domain";

export interface AuthState {
  email: string;
  displayName: string;
  ready: boolean;
  /** Why the last organization (Google) round trip did not sign the user in. */
  notice: string;
  acceptLogin: (session: LoginSession) => void;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const restore = async () => {
      clearCsrfToken();
      try {
        // A Cognito hosted-UI return carries a code; complete it before the
        // session probe, otherwise the app would bounce to /login first.
        const completed = await authenticationApi
          .completeOrganizationSignIn()
          .catch((problem: unknown) => {
            if (active) {
              setNotice(
                problem instanceof Error && problem.message
                  ? problem.message
                  : "Organization sign-in could not be completed. Try again.",
              );
            }
            return null;
          });
        if (!active) return;
        if (completed) {
          setEmail(completed.user.email);
          setDisplayName(completed.user.displayName);
          void ensureCsrfProof();
          return;
        }
        try {
          const user = await authenticationApi.currentUser();
          if (!active) return;
          await authenticationApi.csrfToken().catch(() => undefined);
          if (!active) return;
          setEmail(user.email);
          setDisplayName(user.displayName);
          void ensureCsrfProof();
        } catch {
          if (!active) return;
          clearCsrfToken();
          setEmail("");
          setDisplayName("");
        }
      } finally {
        if (active) setReady(true);
      }
    };
    void restore();
    return () => {
      active = false;
    };
  }, []);

  const signOut = async () => {
    try {
      await authenticationApi.logout();
    } catch {
      // Clear local session state even if remote revocation fails.
    }
    clearCsrfProof();
    localStorage.removeItem("user");
    localStorage.removeItem("project");
    setEmail("");
    setDisplayName("");
  };

  return (
    <AuthContext.Provider
      value={{
        email,
        displayName,
        ready,
        notice,
        acceptLogin: (session) => {
          setNotice("");
          setEmail(session.user.email);
          setDisplayName(session.user.displayName);
          void ensureCsrfProof();
        },
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
