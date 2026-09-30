export type ProjectRole = "OWNER" | "EDITOR" | "VIEWER";
export type ScanStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "INCOMPLETE" | "FAILED";
export type FindingReviewState = "NEEDS_REVIEW" | "TO_FIX" | "ACCEPTED";

export interface SessionUser { id: string; email: string; displayName: string; provider?: string }
export interface LoginSession { user: SessionUser; expiresAt: string }
export interface Project { id: string; name: string; role: ProjectRole }
export interface Scan { id: string; targetType: string; target: string; status: ScanStatus; createdAt: string; completedAt?: string; failureReason?: string; findingCount: number }
export interface Finding { id: string; scanId: string; scanner: string; ruleId: string; title: string; severity: string; location?: string; reviewState: FindingReviewState; assignee?: string; evidence: Record<string, unknown> }
