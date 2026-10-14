import { createContext, useEffect, useState, type ReactNode } from "react";
import { authenticationApi } from "../api/endpoints/authentication";
import { cognitoEnabled, loadCognitoApi } from "../config/cognito";
import type { LoginSession } from "../types/domain";

export interface AuthState {
  email: string;
  displayName: string;
  ready: boolean;
  acceptLogin: (session: LoginSession) => void;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    (cognitoEnabled
      ? loadCognitoApi().then((api) => api.currentUser())
      : authenticationApi.currentUser()
    )
      .then((user) => {
        if (!active) return;
        setEmail(user.email);
        setDisplayName(user.displayName);
      })
      .catch(() => {
        if (!active) return;
        setEmail("");
        setDisplayName("");
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const signOut = async () => {
    if (cognitoEnabled) await (await loadCognitoApi()).logout();
    else await authenticationApi.logout();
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
        acceptLogin: (session) => {
          setEmail(session.user.email);
          setDisplayName(session.user.displayName);
        },
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
