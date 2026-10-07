import { createContext, useEffect, useState, type ReactNode } from "react";
import { authenticationApi } from "../api/endpoints/authentication";
import type { LoginSession } from "../types/domain";

export interface AuthState {
  email: string;
  ready: boolean;
  acceptLogin: (session: LoginSession) => void;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    authenticationApi
      .currentUser()
      .then((user) => {
        if (active) setEmail(user.email);
      })
      .catch(() => {
        if (active) setEmail("");
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const signOut = async () => {
    await authenticationApi.logout();
    localStorage.removeItem("user");
    localStorage.removeItem("project");
    setEmail("");
  };

  return (
    <AuthContext.Provider
      value={{
        email,
        ready,
        acceptLogin: (session) => setEmail(session.user.email),
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
