import type { Finding, FindingReviewState } from "../../types/domain";
export type { Finding, FindingReviewState };
export interface SecurityIdentifier {
  scheme: "CVE" | "CWE" | "WASC" | "OWASP";
  value: string;
}
