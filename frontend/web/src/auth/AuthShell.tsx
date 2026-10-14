import type { ReactNode } from "react";
import { BrandLogo } from "../components/BrandLogo";
import { LoginStory } from "./LoginStory";

/** The login page layout, shared by the Cognito registration and MFA pages. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="login">
      <LoginStory />
      <main className="login-main">
        <div className="login-card">
          <div className="login-brand">
            <BrandLogo variant="lockup" height={56} />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
