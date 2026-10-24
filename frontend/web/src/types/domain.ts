export type ProjectRole = "OWNER" | "EDITOR" | "VIEWER";
export type ScanStatus =
  "QUEUED" | "RUNNING" | "SUCCEEDED" | "INCOMPLETE" | "FAILED";
export type FindingReviewState = "NEEDS_REVIEW" | "TO_FIX" | "ACCEPTED";

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  provider?: string;
}
export interface LoginSession {
  user: SessionUser;
  expiresAt: string;
}
export interface Project {
  id: string;
  name: string;
  role: ProjectRole;
}
export interface Scan {
  id: string;
  targetType: string;
  target: string;
  status: ScanStatus;
  createdAt: string;
  completedAt?: string;
  failureReason?: string;
  findingCount: number;
}
export interface Finding {
  id: string;
  scanId: string;
  scanner: string;
  ruleId: string;
  title: string;
  severity: string;
  location?: string;
  reviewState: FindingReviewState;
  assignee?: string | null;
  evidence: Record<string, unknown>;
}
export interface SecurityDocument {
  id: string;
  title: string;
  url: string;
  sha256?: string;
  fetchedAt: string;
}
export interface GlobalDocuments {
  canManage: boolean;
  documents: SecurityDocument[];
}
export interface ProjectMember {
  id?: string;
  email: string;
  displayName: string;
  role: ProjectRole;
}
export interface ProjectMembers {
  members: ProjectMember[];
  invitations: unknown[];
}
export interface NotificationPreferences {
  inApp?: boolean;
  telegram?: boolean;
  scanCompleted?: boolean;
  highFindings?: boolean;
}
export interface ProjectNotifications {
  preferences: NotificationPreferences;
  notifications: import("../layout/NotificationPanel").NotificationItem[];
}
/** Whether the Ollama provider can serve AI requests right now. */
export interface AiStatus {
  available: boolean;
  reason: string;
  model?: string;
}
export type ServiceHealthStatus = "up" | "down" | "not_running";
export interface ServiceHealthItem {
  id: string;
  name: string;
  group: "Application" | "Infrastructure";
  optional: boolean;
  status: ServiceHealthStatus;
  detail: string;
  latencyMs: number;
}
/** Platform health; only project Owners may read it (`visible` is false otherwise). */
export interface ServiceHealth {
  visible: boolean;
  checkedAt: string | null;
  services: ServiceHealthItem[];
  error?: string;
}
export interface TelegramStatus {
  configured: boolean;
  connected: boolean;
  username?: string;
}
export interface Repository {
  id: string;
  name: string;
  defaultBranch: string;
  cloneUrl: string;
}
export interface InsightMetrics {
  needsReview?: number;
  highPriority?: number;
  reopened?: number;
  meanTimeToRemediateHours?: number;
  recurring?: { ruleId: string; title: string; scanCount: number }[];
  sourceRisk?: { source: string; highPriority: number; findings: number }[];
}
