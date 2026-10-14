import type { CSSProperties } from "react";
import {
  Check,
  CodeXml,
  FileSearch,
  Globe,
  LayoutDashboard,
  ListChecks,
  ScanLine,
} from "lucide-react";
import loginStory from "../assets/login-story.webp";
import { cognitoEnabled } from "../config/cognito";

/** Navy photo panel beside the sign-in form; hidden below 1024 px. */
export function LoginStory() {
  return (
    <aside
      className="login-story"
      style={
        {
          "--login-story-image": `url(${loginStory})`,
        } as CSSProperties
      }
    >
      <div className="login-hero">
        <h1 className="login-slogan">
          Unified Hub <span>For Modern Security</span>
        </h1>
        <ul className="login-capabilities">
          <li>
            <span className="login-capability-icon" aria-hidden="true">
              <CodeXml size={18} />
            </span>
            Scan code
          </li>
          <li>
            <span className="login-capability-icon" aria-hidden="true">
              <Globe size={18} />
            </span>
            Test web applications
          </li>
          <li>
            <span className="login-capability-icon" aria-hidden="true">
              <FileSearch size={18} />
            </span>
            Review findings
          </li>
        </ul>
        <ol className="login-journey" aria-label="Typical SecureHub path">
          <li>
            <LayoutDashboard size={14} aria-hidden="true" />
            Overview
          </li>
          <li>
            <ScanLine size={14} aria-hidden="true" />
            Scans
          </li>
          <li>
            <ListChecks size={14} aria-hidden="true" />
            Findings
          </li>
        </ol>
      </div>
      <ul className="login-trust" aria-label="Access safeguards">
        <li>
          <Check size={14} aria-hidden="true" />
          {cognitoEnabled
            ? "Verified-email accounts with MFA"
            : "Workspace-granted accounts"}
        </li>
        <li>
          <Check size={14} aria-hidden="true" />
          HttpOnly session cookie
        </li>
        <li>
          <Check size={14} aria-hidden="true" />
          Project-scoped scans
        </li>
      </ul>
    </aside>
  );
}
