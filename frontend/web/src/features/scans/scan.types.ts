import type { Scan, ScanStatus } from "../../types/domain";
export type { Scan, ScanStatus };
export interface ScanProfile {
  id: string;
  scanType: string;
  name: string;
  targetUrl?: string;
  repositoryId?: string;
  frequency: string;
  enabled: boolean;
  scheduleHour: number;
  scheduleDay: number;
  authorizationConfirmed: boolean;
  repositoryName?: string;
  nextRunAt?: string | null;
}
export interface ScanProfileInput {
  scan_type: string;
  name: string;
  repository_id: string;
  target_url: string;
  frequency: "MANUAL" | "DAILY" | "WEEKLY" | "MONTHLY";
  schedule_hour: number;
  schedule_day: number;
  enabled: boolean;
  authorization_confirmed: boolean;
}
export interface ScanTypeDefinition {
  id: string;
  label: string;
  description: string;
  targetKind: "repository" | "url";
  icon?: string;
  configured: boolean;
}
export interface RepositoryOption {
  id: string;
  name: string;
  defaultBranch: string;
}
