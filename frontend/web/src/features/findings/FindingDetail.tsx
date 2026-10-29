import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import type { apiRequest } from "../../api/client";
import { IconAction } from "../../components/IconAction";
import { SeverityBadge } from "../../components/SeverityBadge";
import { useToast } from "../../components/Toaster";
import { REVIEW_STATE_LABELS, scannerName } from "../../lib/format";
import type {
  Finding,
  FindingReviewState,
  ProjectMember,
  ProjectRole,
} from "../../types/domain";
import { getSecurityIdentifiers } from "./SecurityIdentifiers";

interface AnalysisResult {
  summary: string;
  falsePositiveAssessment: string;
  confidence: number;
  risk: string;
  rationale: string;
  remediation: string[];
  verification: string[];
  citations: string[];
  referenceDocuments?: { id: string; url: string; title: string }[];
  limitations: string[];
}
interface Analysis {
  id?: string;
  status: string;
  result?: AnalysisResult;
  model: string;
  createdAt: string;
  reused?: boolean;
}
interface FindingDetailProps {
  projectId: string;
  finding?: Finding;
  role: ProjectRole;
  members: ProjectMember[];
  api: typeof apiRequest;
  reload: () => Promise<unknown>;
}

export function FindingDetail({
  projectId,
  finding,
  role,
  members,
  api,
  reload,
}: FindingDetailProps) {
  const [analysis, setAnalysis] = useState<Analysis | null>(null),
    // AI work and finding saves are tracked apart so a review-state save never
    // shows the AI loading label.
    [aiBusy, setAiBusy] = useState(false),
    // The finding whose stored advisory lookup has finished. Until it matches the open finding,
    // show no AI action: the lookup is not an AI request and may find an existing advisory.
    [historyFor, setHistoryFor] = useState<string | null>(null),
    [saving, setSaving] = useState(false),
    [assigning, setAssigning] = useState(false),
    [assignee, setAssignee] = useState(""),
    [copied, setCopied] = useState(false);
  const canReview = role !== "VIEWER";
  const notify = useToast();
  const historyLoading = Boolean(finding?.id) && historyFor !== finding?.id;
  useEffect(() => {
    setAssignee(finding?.assignee || members[0]?.email || "");
  }, [finding?.id, finding?.assignee, members]);
  // Stored analyses belong to the finding, so reload them only when another finding is opened.
  useEffect(() => {
    setAnalysis(null);
    setAssigning(false);
    setCopied(false);
    const findingId = finding?.id;
    if (!findingId) return;
    let active = true;
    api<Analysis[]>(
      `/v1/projects/${projectId}/analyses?finding_id=${encodeURIComponent(findingId)}`,
    )
      .then((items) => {
        if (active)
          setAnalysis(
            items.find((item) => item.status === "COMPLETED") || null,
          );
      })
      .catch((error: unknown) => {
        if (active)
          notify(
            error instanceof Error
              ? error.message
              : "Could not load AI analysis.",
            "danger",
          );
      })
      .finally(() => {
        if (active) setHistoryFor(findingId);
      });
    return () => {
      active = false;
    };
  }, [api, projectId, finding?.id, notify]);
  if (!finding)
    return (
      <div className="findings-placeholder">
        Select a finding to review its evidence.
      </div>
    );
  const explain = async () => {
    setAiBusy(true);
    try {
      setAnalysis(
        await api<Analysis>(
          `/v1/projects/${projectId}/findings/${finding.id}/analysis`,
          { method: "POST" },
        ),
      );
    } catch (error: unknown) {
      // AI availability is only known when the button is used; a 503 reads "AI unavailable: …".
      notify(
        error instanceof Error
          ? error.message
          : "Could not analyze this finding.",
        "danger",
      );
    } finally {
      setAiBusy(false);
    }
  };
  const updateFinding = async (change: {
    assignee?: string;
    review_state?: FindingReviewState;
  }) => {
    setSaving(true);
    try {
      await api(`/v1/projects/${projectId}/findings/${finding.id}`, {
        method: "PATCH",
        body: JSON.stringify(change),
      });
      setAssigning(false);
      await reload();
    } catch (error: unknown) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not update the finding.",
        "danger",
      );
    } finally {
      setSaving(false);
    }
  };
  // Never show the previous finding's advisory while this one's lookup is pending.
  const result = historyLoading ? undefined : analysis?.result;
  const identifiers = getSecurityIdentifiers(finding);
  const copyAdvisory = async () => {
    if (!result || !analysis) return;
    const text = [
      `Model: ${analysis.model}`,
      result.summary,
      result.rationale,
      ...result.remediation,
    ].join("\n");
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopied(true);
  };
  return (
    <div className="findings-detail-inner">
      <SeverityBadge
        severity={finding.severity}
        scanner={finding.scanner}
        showNative="when-different"
      />
      <h2 className="mono-heading">{finding.title}</h2>
      <p>
        {scannerName(finding.scanner)} · {finding.ruleId}
        {finding.location ? ` · ${finding.location}` : ""}
      </p>
      <div className="identifierrow">
        {identifiers.map((id) => (
          <span className="identifier" key={id}>
            {id}
          </span>
        ))}
        {!identifiers.length && (
          <span className="identifier muted">
            No CVE/CWE mapping supplied by scanner
          </span>
        )}
      </div>
      <div className="inline">
        {canReview ? (
          <>
            {!analysis && !historyLoading && (
              <button
                className="primary"
                disabled={aiBusy || saving}
                onClick={explain}
              >
                {aiBusy ? "Loading AI recommendation…" : "Explain with AI"}
              </button>
            )}
            <button
              className="secondary"
              disabled={saving}
              onClick={() => setAssigning(!assigning)}
            >
              Assign reviewer
            </button>
          </>
        ) : (
          <p>
            Editors and Owners can change review state or request AI analysis.
          </p>
        )}
      </div>
      {assigning && canReview && (
        <div className="inline">
          <select
            aria-label="Assignee"
            value={assignee}
            onChange={(event) => setAssignee(event.target.value)}
          >
            {members.map((member) => (
              <option key={member.id || member.email} value={member.email}>
                {member.displayName} — {member.email}
              </option>
            ))}
          </select>
          <button
            className="primary"
            disabled={!assignee || saving}
            onClick={() => updateFinding({ assignee })}
          >
            Save assignment
          </button>
        </div>
      )}
      {canReview && (
        <div className="inline">
          <b>Review state:</b>
          {(
            Object.entries(REVIEW_STATE_LABELS) as [
              FindingReviewState,
              string,
            ][]
          ).map(([value, label]) => (
            <button
              key={value}
              className="secondary"
              disabled={saving || finding.reviewState === value}
              onClick={() => updateFinding({ review_state: value })}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <dl className="drawer-facts">
        <dt>Scan</dt>
        <dd>{finding.scanId}</dd>
        <dt>Scanner</dt>
        <dd>{scannerName(finding.scanner)}</dd>
        <dt>Scanner severity</dt>
        <dd>{finding.severity}</dd>
        <dt>Rule</dt>
        <dd>{finding.ruleId}</dd>
        <dt>Location</dt>
        <dd>{finding.location || "Not supplied"}</dd>
        <dt>Review state</dt>
        <dd>{REVIEW_STATE_LABELS[finding.reviewState]}</dd>
        <dt>Assignee</dt>
        <dd>{finding.assignee || "Unassigned"}</dd>
      </dl>
      <div>
        <h3>Scanner evidence</h3>
        <pre className="evidence">
          {JSON.stringify(finding.evidence || {}, null, 2)}
        </pre>
      </div>
      <section className="findings-ai">
        <h3>AI advisory</h3>
        <p>Advisory: does not change findings.</p>
        {!result && !historyLoading && (
          <div className="alert info">
            Request an evidence-bound advisory. AI cannot change code, start
            scans, or classify this finding.
          </div>
        )}
        {result && analysis && (
          <>
            <p>
              <b>Model: {analysis.model}</b>
            </p>
            <pre>{result.summary}</pre>
            <p>{result.rationale}</p>
            <h4>Remediation</h4>
            <ol>
              {result.remediation.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <h4>Verification</h4>
            <ol>
              {result.verification.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p>
              Context findings ({result.citations.length})
              {result.citations.length
                ? `: ${result.citations.join(", ")}`
                : ""}
            </p>
            {result.referenceDocuments?.length ? (
              <ul>
                {result.referenceDocuments.map((document) => (
                  <li key={document.id}>
                    <a href={document.url} target="_blank" rel="noreferrer">
                      {document.title}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="alert warn">{result.limitations.join(" ")}</div>
            <IconAction
              label={copied ? "Copied" : "Copy advisory"}
              onClick={copyAdvisory}
            >
              <Copy size={16} />
            </IconAction>
          </>
        )}
      </section>
    </div>
  );
}
