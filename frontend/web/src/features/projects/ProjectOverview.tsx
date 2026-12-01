import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock3,
  Code2,
  Globe,
  Plus,
} from "lucide-react";
import type { Ref } from "react";
import {
  SEVERITY_LABELS,
  severityLevel,
  type SeverityLevel,
} from "../../components/SeverityBadge";
import { StatusBadge } from "../../components/StatusBadge";
import { elapsed, REVIEW_STATE_LABELS } from "../../lib/format";
import "./ProjectOverview.css";
import type {
  InsightMetrics,
  Project,
  ProjectDashboard,
  ProjectMembers,
  Repository,
  Scan,
} from "../../types/domain";

const SEVERITY_ORDER: SeverityLevel[] = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
  "unmapped",
];

type SeverityTotal = {
  level: SeverityLevel;
  count: number;
};

function groupSeverityCounts(counts: Record<string, number>): SeverityTotal[] {
  const totals: Record<SeverityLevel, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
    unmapped: 0,
  };

  Object.entries(counts).forEach(([severity, count]) => {
    if (!Number.isFinite(count) || count <= 0) return;
    totals[severityLevel(severity)] += count;
  });

  return SEVERITY_ORDER.filter((level) => totals[level] > 0).map((level) => ({
    level,
    count: totals[level],
  }));
}

function targetLabel(scan: Scan, repositories: Repository[]) {
  if (scan.targetType !== "SAST") return scan.target;
  return (
    repositories.find((repository) => String(repository.id) === scan.target)
      ?.name || scan.target
  );
}

function reviewCount(insights: InsightMetrics) {
  return insights.needsReview;
}

function highPriorityCount(insights: InsightMetrics) {
  return insights.highPriority;
}

interface AttentionState {
  tone: string;
  label: string;
  title: string;
  copy: string;
  prioritizeScans: boolean;
}

function getAttention(
  hasFailures: boolean,
  hasReviewQueue: boolean,
  failedScans: number,
  needsReview: number,
): AttentionState {
  const failureCountLabel = `${failedScans} scan${failedScans === 1 ? "" : "s"}`;
  const failurePronoun = failedScans === 1 ? "its" : "their";
  if (hasFailures) {
    return {
      tone: "danger",
      label: "Action required",
      title: `${failedScans} scan${failedScans === 1 ? "" : "s"} failed`,
      copy: `${failureCountLabel} failed in the last 30 days. Review ${failurePronoun} failure details before configuring another scan.`,
      prioritizeScans: true,
    };
  }
  if (hasReviewQueue) {
    return {
      tone: "warning",
      label: "Findings need review",
      title: `${needsReview} finding${needsReview === 1 ? "" : "s"} need review`,
      copy: "Review these findings and assign ownership where needed.",
      prioritizeScans: false,
    };
  }
  return {
    tone: "success",
    label: "Review queue clear",
    title: "No findings waiting for review",
    copy: "No scan failures in the last 30 days.",
    prioritizeScans: true,
  };
}

export function ProjectOverview({
  project,
  headingRef,
  repos,
  scans,
  members,
  insights,
  dashboard,
  onConfigureScan,
  onViewFindings,
  onViewScans,
  onViewScan,
}: {
  project: Project;
  headingRef: Ref<HTMLHeadingElement>;
  repos: Repository[];
  scans: Scan[];
  members: ProjectMembers;
  insights: InsightMetrics;
  dashboard: ProjectDashboard;
  onConfigureScan: () => void;
  onViewFindings: () => void;
  onViewScans: () => void;
  onViewScan: (scan: Scan) => void;
}) {
  const needsReview = reviewCount(insights);
  const highPriority = highPriorityCount(insights);
  const activeScans = dashboard.activeScanCount;
  const failedScans = dashboard.failedScansLast30Days;
  const severityTotals = groupSeverityCounts(dashboard.severityCounts || {});
  const severityTotal = severityTotals.reduce(
    (total, item) => total + item.count,
    0,
  );
  const totalFindings = Math.max(insights.total, severityTotal);
  const assigneeByEmail = new Map(
    (members.members || []).map(
      (member) =>
        [
          member.email.toLowerCase(),
          member.displayName || member.email,
        ] as const,
    ),
  );
  const priorityFindings = insights.priorityFindings ?? [];
  const recentScans = scans.slice(0, 3);
  const recurringRules = (insights.recurring ?? []).slice(0, 2);
  const sourceRisks = (insights.sourceRisk ?? []).slice(0, 3);
  const hasFailures = failedScans > 0;
  const hasReviewQueue = needsReview > 0;
  const attention = getAttention(
    hasFailures,
    hasReviewQueue,
    failedScans,
    needsReview,
  );
  const {
    tone: attentionTone,
    label: attentionLabel,
    title: attentionTitle,
    copy: attentionCopy,
    prioritizeScans,
  } = attention;
  const primaryAction = prioritizeScans ? onViewScans : onViewFindings;
  const primaryActionLabel = prioritizeScans ? "View scans" : "View findings";
  const secondaryAction = prioritizeScans ? onViewFindings : onViewScans;
  const secondaryActionLabel = prioritizeScans ? "View findings" : "View scans";
  const severityBreakdownAvailable = severityTotal > 0 || totalFindings === 0;
  const memberCount = members.members?.length || 0;

  const renderHeadAction = () =>
    project.role === "VIEWER" ? (
      <button className="secondary" type="button" onClick={onViewScans}>
        View scans
      </button>
    ) : (
      <button
        className="primary page-action"
        type="button"
        onClick={onConfigureScan}
      >
        <Plus size={16} aria-hidden="true" /> Configure a scan
      </button>
    );

  const renderStateIcon = () =>
    hasFailures || hasReviewQueue ? (
      <CircleAlert size={15} aria-hidden="true" />
    ) : (
      <CircleCheck size={15} aria-hidden="true" />
    );

  const renderSeverityBreakdown = () =>
    severityBreakdownAvailable ? (
      <>
        {totalFindings === 0 ? (
          <p className="overview-severity-note">
            No findings have been recorded yet.
          </p>
        ) : (
          <>
            {severityTotals.length > 0 && (
              <div className="overview-severity-bar" aria-hidden="true">
                {severityTotals.map(({ level, count }) => (
                  <span
                    className={`overview-severity-segment severity-${level}`}
                    key={level}
                    style={{ flexGrow: count }}
                  />
                ))}
              </div>
            )}
            <ul className="overview-severity-legend">
              {severityTotals.map(({ level, count }) => (
                <li key={level}>
                  <span
                    className={`overview-severity-dot severity-${level}`}
                    aria-hidden="true"
                  />
                  {SEVERITY_LABELS[level]} {count}
                </li>
              ))}
            </ul>
            {totalFindings > severityTotal && (
              <p className="overview-severity-note">
                Project totals are refreshing; severity counts may differ
                briefly.
              </p>
            )}
          </>
        )}
      </>
    ) : (
      <p className="overview-severity-note">
        Severity breakdown is unavailable right now.
      </p>
    );

  const renderInsightGrids = () => (
    <>
      <div className="overview-content-grid">
        <section className="card overview-card">
          <div className="overview-section-header">
            <div>
              <h2 className="card-heading">Priority findings</h2>
              <p>Highest-severity findings across this project.</p>
            </div>
            <button
              className="linkbutton overview-link"
              type="button"
              onClick={onViewFindings}
            >
              All findings <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
          {priorityFindings.length ? (
            <div className="overview-finding-list">
              {priorityFindings.map((finding) => {
                const level = severityLevel(finding.severity);
                const source = finding.targetType;
                const location = finding.location?.trim();
                const assignee = finding.assignee?.trim();
                const assigneeName = assignee
                  ? assigneeByEmail.get(assignee.toLowerCase()) || assignee
                  : "Unassigned";
                const meta = [
                  source,
                  location,
                  assigneeName,
                  REVIEW_STATE_LABELS[finding.reviewState],
                ]
                  .filter(Boolean)
                  .join(" · ");

                return (
                  <button
                    className="overview-finding-row"
                    type="button"
                    key={finding.id}
                    onClick={onViewFindings}
                    aria-label={
                      `${finding.title}: ${SEVERITY_LABELS[level]}, ${meta}. ` +
                      "Open findings."
                    }
                  >
                    <span
                      className={`overview-finding-marker severity-${level}`}
                      aria-hidden="true"
                    />
                    <span className="overview-finding-copy">
                      <span className="overview-finding-title">
                        {finding.title}
                      </span>
                      <span className="overview-finding-meta">{meta}</span>
                    </span>
                    <span
                      className={`overview-finding-badge severity-${level}`}
                    >
                      {SEVERITY_LABELS[level]}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="empty">
              No findings are available for this project.
            </div>
          )}
        </section>

        <section className="card overview-card">
          <div className="overview-section-header">
            <div>
              <h2 className="card-heading">Recent scans</h2>
              <p>Most recent scans in this project.</p>
            </div>
            <button
              className="linkbutton overview-link"
              type="button"
              onClick={onViewScans}
            >
              All scans <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
          {recentScans.length ? (
            <div className="overview-scan-list">
              {recentScans.map((scan) => {
                const TargetIcon = scan.targetType === "DAST" ? Globe : Code2;
                return (
                  <button
                    className="overview-scan-row"
                    type="button"
                    key={scan.id}
                    onClick={() => onViewScan(scan)}
                  >
                    <span className="overview-scan-icon">
                      <TargetIcon size={16} aria-hidden="true" />
                    </span>
                    <span className="overview-scan-copy">
                      <span className="overview-scan-title">
                        {scan.targetType} · {targetLabel(scan, repos)}
                      </span>
                      <span className="overview-scan-meta">
                        {scan.targetType === "SAST"
                          ? "Repository"
                          : "DAST target"}
                        {" · "}
                        {elapsed(scan.createdAt)}
                      </span>
                    </span>
                    <StatusBadge status={scan.status} />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="empty">No scans have run for this project yet.</div>
          )}
        </section>
      </div>

      <div className="overview-bottom-grid">
        <section className="card overview-card">
          <div className="overview-section-header">
            <div>
              <h2 className="card-heading">Rules seen in multiple scans</h2>
              <p>The same rule was reported in separate scans.</p>
            </div>
          </div>
          {recurringRules.length ? (
            <div className="overview-insight-list">
              {recurringRules.map((item) => (
                <div
                  className="overview-insight-row"
                  key={`${item.ruleId}:${item.title}`}
                >
                  <span className="overview-insight-name">
                    {item.title}
                    <span className="overview-insight-sub mono">
                      {item.ruleId}
                    </span>
                  </span>
                  <span className="overview-insight-value">
                    {item.scanCount} scans
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty">
              No rules have appeared in multiple scans yet.
            </div>
          )}
        </section>

        <section className="card overview-card">
          <div className="overview-section-header">
            <div>
              <h2 className="card-heading">Findings by source</h2>
              <p>
                Top repositories and DAST targets by high-priority findings.
              </p>
            </div>
          </div>
          {sourceRisks.length ? (
            <div className="overview-insight-list">
              {sourceRisks.map((item) => (
                <div className="overview-insight-row" key={item.source}>
                  <span className="overview-insight-name overview-source-name">
                    {item.source}
                  </span>
                  <span className="overview-insight-value">
                    {item.highPriority} high-priority · {item.findings} finding
                    {item.findings === 1 ? "" : "s"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty">No source findings have been recorded.</div>
          )}
        </section>
      </div>
    </>
  );

  const renderMetrics = () => (
    <div className="overview-metrics">
      <section className="overview-metric card">
        <div className="overview-metric-heading">
          <h2>High-priority findings</h2>
          <span className="overview-metric-icon tone-warning">
            <CircleAlert size={16} aria-hidden="true" />
          </span>
        </div>
        <p className="overview-metric-value">
          <strong>{highPriority}</strong>
          <span>Critical or high severity</span>
        </p>
      </section>
      <section className="overview-metric card">
        <div className="overview-metric-heading">
          <h2>Scans in progress</h2>
          <span className="overview-metric-icon tone-info">
            <Clock3 size={16} aria-hidden="true" />
          </span>
        </div>
        <p className="overview-metric-value">
          <strong>{activeScans}</strong>
          <span>Currently active</span>
        </p>
      </section>
      <section className="overview-metric card">
        <div className="overview-metric-heading">
          <h2>Failed scans</h2>
          <span
            className={`overview-metric-icon ${failedScans ? "tone-danger" : ""}`}
          >
            <CircleX size={16} aria-hidden="true" />
          </span>
        </div>
        <p className="overview-metric-value">
          <strong className={failedScans ? "text-danger" : ""}>
            {failedScans}
          </strong>
          <span>In the last 30 days</span>
        </p>
      </section>
    </div>
  );

  return (
    <div className="project-overview">
      <div className="pagehead overview-pagehead">
        <div className="overview-page-title">
          <p className="overview-eyebrow">Project overview</p>
          <h1 ref={headingRef} tabIndex={-1}>
            {project.name}
          </h1>
        </div>
        <div className="overview-head-actions">
          <span className="overview-context">
            {repos.length} {repos.length === 1 ? "repository" : "repositories"}
            <span aria-hidden="true"> · </span>
            {memberCount} {memberCount === 1 ? "member" : "members"}
          </span>
          {renderHeadAction()}
        </div>
      </div>

      <section
        className={`overview-hero tone-${attentionTone}`}
        aria-labelledby="overview-attention-title"
      >
        <div className="overview-hero-main">
          <div className="overview-state-label">
            {renderStateIcon()}
            <span>{attentionLabel}</span>
          </div>
          <h2 id="overview-attention-title" className="overview-hero-title">
            {attentionTitle}
          </h2>
          <p className="overview-hero-copy">{attentionCopy}</p>
          <div className="overview-hero-actions">
            <button className="primary" type="button" onClick={primaryAction}>
              {primaryActionLabel} <ArrowRight size={15} aria-hidden="true" />
            </button>
            <button
              className="secondary"
              type="button"
              onClick={secondaryAction}
            >
              {secondaryActionLabel}
            </button>
          </div>
        </div>

        <section className="overview-severity" aria-labelledby="severity-title">
          <h2 id="severity-title" className="overview-severity-title">
            Project findings by severity
          </h2>
          <p className="overview-severity-total">
            <strong>{totalFindings}</strong>
            <span>total findings</span>
          </p>
          {renderSeverityBreakdown()}
        </section>
      </section>

      {renderMetrics()}

      {renderInsightGrids()}
    </div>
  );
}
