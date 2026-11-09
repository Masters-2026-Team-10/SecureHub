export type ProjectRole = "OWNER" | "EDITOR" | "VIEWER";
export type ScanStatus =
  | "QUEUED"
  | "RUNNING"
  | "RETRY_WAIT"
  | "PROCESSING_RESULTS"
  | "CANCELLATION_REQUESTED"
  | "SUCCEEDED"
  | "INCOMPLETE"
  | "FAILED"
  | "CANCELLED";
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
export interface ProjectDashboard {
  role?: ProjectRole;
  scanCount: number;
  scanStatusCounts: Record<string, number>;
  activeScanCount: number;
  failedScansLast30Days: number;
  severityCounts: Record<string, number>;
  limitations: string[];
}
export interface ScannerWarnings {
  count: number;
  syntax: number;
  timeouts: number;
  other: number;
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
  /** Coverage warnings from a scan that still completed and imported findings. */
  scannerWarnings?: ScannerWarnings;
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
export type PriorityFinding = Omit<Finding, "evidence"> & {
  targetType: string;
};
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
export interface ProjectInvitation {
  id: string;
  email: string;
  role: ProjectRole;
  expiresAt: string;
  acceptedAt?: string | null;
  createdAt?: string;
}
export interface ProjectMembers {
  members: ProjectMember[];
  invitations: ProjectInvitation[];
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
  total: number;
  needsReview: number;
  highPriority: number;
  reopened: number;
  meanTimeToRemediateHours: number | null;
  recurring: { ruleId: string; title: string; scanCount: number }[];
  sourceRisk: { source: string; highPriority: number; findings: number }[];
  priorityFindings: PriorityFinding[];
}
