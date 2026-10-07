import { useEffect, useState } from "react";
import type { apiRequest } from "../../api/client";
import type {
  Finding,
  FindingReviewState,
  ProjectMember,
  ProjectRole,
} from "../../types/domain";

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
  provider: string;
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
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState(""),
    [assigning, setAssigning] = useState(false),
    [assignee, setAssignee] = useState("");
  useEffect(() => {
    setAnalysis(null);
    setProblem("");
    setAssigning(false);
    setAssignee(finding?.assignee || members[0]?.email || "");
    if (!finding?.id) return;
    let active = true;
    setBusy(true);
    api<Analysis[]>(
      `/v1/projects/${projectId}/analyses?finding_id=${encodeURIComponent(finding.id)}`,
    )
      .then((items) => {
        if (active)
          setAnalysis(
            items.find((item) => item.status === "COMPLETED") || null,
          );
      })
      .catch((e: unknown) => {
        if (active)
          setProblem(
            e instanceof Error ? e.message : "Could not load AI analysis.",
          );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [api, projectId, finding?.id, finding?.assignee, members]);
  if (!finding)
    return (
      <section className="card detail empty">
        Select a finding to review its evidence.
      </section>
    );
  const explain = async () => {
    setBusy(true);
    setProblem("");
    try {
      const body = await api<Analysis>(
        `/v1/projects/${projectId}/findings/${finding.id}/analysis${analysis ? "?force=true" : ""}`,
        { method: "POST" },
      );
      setAnalysis(body);
    } catch (e: unknown) {
      setProblem(
        e instanceof Error ? e.message : "Could not analyze this finding.",
      );
    } finally {
      setBusy(false);
    }
  };
  const updateFinding = async (change: {
    assignee?: string;
    review_state?: FindingReviewState;
  }) => {
    setBusy(true);
    setProblem("");
    try {
      await api(`/v1/projects/${projectId}/findings/${finding.id}`, {
        method: "PATCH",
        body: JSON.stringify(change),
      });
      setAssigning(false);
      await reload();
    } catch (e: unknown) {
      setProblem(
        e instanceof Error ? e.message : "Could not update the finding.",
      );
    } finally {
      setBusy(false);
    }
  };
  const a = analysis?.result;
  const securityIdentifiers = (() => {
    const evidence = finding.evidence || {},
      values: string[] = [];
    const add = (prefix: string, value: unknown) => {
      (Array.isArray(value) ? value : [value])
        .filter(Boolean)
        .forEach((item: unknown) => {
          const text = String(item);
          values.push(
            text.toUpperCase().startsWith(prefix) ? text : `${prefix}-${text}`,
          );
        });
    };
    add("CVE", evidence.cve || evidence.cves);
    add("CWE", evidence.cweId || evidence.cwe);
    add("WASC", evidence.wascId);
    add("OWASP", evidence.owasp);
    if (/^CVE-\d{4}-\d+$/i.test(finding.ruleId || ""))
      values.push(finding.ruleId.toUpperCase());
    return [...new Set(values)];
  })();
  return (
    <section className="card detail">
      <div className="detailhead">
        <div>
          <span className={"sev " + finding.severity.toLowerCase()}>
            {finding.severity}
          </span>
          <h2>{finding.title}</h2>
          <p>
            {finding.scanner} rule {finding.ruleId}
          </p>
          <div className="identifierrow">
            {securityIdentifiers.map((id) => (
              <span className="identifier" key={id}>
                {id}
              </span>
            ))}
            {!securityIdentifiers.length && (
              <span className="identifier muted">
                No CVE/CWE mapping supplied by scanner
              </span>
            )}
          </div>
        </div>
        <div>
          <button className="primary" disabled={busy} onClick={explain}>
            {busy
              ? "Loading AI recommendation…"
              : analysis
                ? "Regenerate AI recommendation"
                : "Explain with AI"}
          </button>
          <button
            className="secondary"
            disabled={busy || role === "VIEWER"}
            onClick={() => setAssigning(!assigning)}
          >
            Assign reviewer
          </button>
        </div>
      </div>
      {assigning && (
        <div className="inline findingactions">
          <select
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            {members.map((member) => (
              <option key={member.id} value={member.email}>
                {member.displayName} — {member.email}
              </option>
            ))}
          </select>
          <button
            className="primary"
            disabled={!assignee || busy}
            onClick={() => updateFinding({ assignee })}
          >
            Save assignment
          </button>
        </div>
      )}
      {role !== "VIEWER" && (
        <div className="inline findingactions">
          <b>Review state:</b>
          <button
            className="secondary"
            disabled={busy || finding.reviewState === "NEEDS_REVIEW"}
            onClick={() => updateFinding({ review_state: "NEEDS_REVIEW" })}
          >
            Needs review
          </button>
          <button
            className="secondary"
            disabled={busy || finding.reviewState === "TO_FIX"}
            onClick={() => updateFinding({ review_state: "TO_FIX" })}
          >
            Mark to fix
          </button>
          <button
            className="secondary"
            disabled={busy || finding.reviewState === "ACCEPTED"}
            onClick={() => updateFinding({ review_state: "ACCEPTED" })}
          >
            Accept
          </button>
        </div>
      )}
      <div className="detailgrid">
        <section>
          <h3>Finding details</h3>
          <dl>
            <dt>Project</dt>
            <dd>{projectId}</dd>
            <dt>Scan</dt>
            <dd>{finding.scanId}</dd>
            <dt>Scanner</dt>
            <dd>{finding.scanner}</dd>
            <dt>Rule ID</dt>
            <dd>{finding.ruleId}</dd>
            <dt>Security IDs</dt>
            <dd>
              {securityIdentifiers.join(", ") || "Not supplied by scanner"}
            </dd>
            <dt>Location</dt>
            <dd>{finding.location || "Not supplied"}</dd>
            <dt>Review state</dt>
            <dd>{finding.reviewState}</dd>
            <dt>Assignee</dt>
            <dd>{finding.assignee || "Unassigned"}</dd>
          </dl>
          <h4>Scanner evidence</h4>
          <pre className="evidence">
            {JSON.stringify(finding.evidence || {}, null, 2)}
          </pre>
        </section>
        <section>
          <h3>AI recommendation</h3>
          {problem && <div className="alert danger">{problem}</div>}
          {!a && (
            <div className="alert info">
              Request an evidence-bound advisory. AI cannot change code, start
              scans, or classify this finding.
            </div>
          )}
          {a && (
            <>
              <div className="alert info">
                <b>
                  {analysis.provider} · {analysis.model}
                </b>
                <br />
                {a.summary}
                <small className="analysisstamp">
                  Saved {new Date(analysis.createdAt).toLocaleString()}
                  {analysis.reused ? " · reused" : ""}
                </small>
              </div>
              <dl>
                <dt>False-positive assessment</dt>
                <dd>{a.falsePositiveAssessment.replaceAll("_", " ")}</dd>
                <dt>Confidence</dt>
                <dd>{Math.round(a.confidence * 100)}%</dd>
                <dt>Risk</dt>
                <dd>{a.risk}</dd>
              </dl>
              <p>{a.rationale}</p>
              <h4>Remediation</h4>
              <ol>
                {a.remediation.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ol>
              <h4>Verification</h4>
              <ol>
                {a.verification.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ol>
              <h4>Evidence citations</h4>
              <p>{a.citations.join(", ") || "None"}</p>
              <h4>Reference documents supplied</h4>
              {a.referenceDocuments?.length ? (
                <ul>
                  {a.referenceDocuments.map((document) => (
                    <li key={document.id}>
                      <a href={document.url} target="_blank" rel="noreferrer">
                        {document.title}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>None</p>
              )}
              <div className="alert warn">{a.limitations.join(" ")}</div>
            </>
          )}
        </section>
      </div>
    </section>
  );
}
