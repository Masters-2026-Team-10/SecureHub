import { useEffect, useState } from "react";
import { DEMO } from "../../types/common";

export function FindingDetail({ finding, role, members, api, reload }: any) {
  const [analysis, setAnalysis] = useState<any>(null),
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
    let active=true;
    setBusy(true);
    api(`/v1/projects/${localStorage.project || DEMO}/analyses?finding_id=${encodeURIComponent(finding.id)}`)
      .then((items:any[])=>{if(active)setAnalysis(items.find((item:any)=>item.status==="COMPLETED")||null)})
      .catch((e:any)=>{if(active)setProblem(e.message)})
      .finally(()=>{if(active)setBusy(false)});
    return ()=>{active=false};
  }, [finding?.id]);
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
      const body=await api(
        `/v1/projects/${localStorage.project || DEMO}/findings/${finding.id}/analysis${analysis?"?force=true":""}`,
        {method:"POST"},
      );
      setAnalysis(body);
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setBusy(false);
    }
  };
  const updateFinding = async (change: any) => {
    setBusy(true);
    setProblem("");
    try {
      await api(
        `/v1/projects/${localStorage.project || DEMO}/findings/${finding.id}`,
        { method: "PATCH", body: JSON.stringify(change) },
      );
      setAssigning(false);
      await reload();
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setBusy(false);
    }
  };
  const a = analysis?.result;
  const securityIdentifiers=(()=>{
    const evidence=finding.evidence||{}, values:any[]=[];
    const add=(prefix:string,value:any)=>{(Array.isArray(value)?value:[value]).filter(Boolean).forEach((item:any)=>{const text=String(item);values.push(text.toUpperCase().startsWith(prefix)?text:`${prefix}-${text}`)})};
    add("CVE",evidence.cve||evidence.cves); add("CWE",evidence.cweId||evidence.cwe); add("WASC",evidence.wascId); add("OWASP",evidence.owasp);
    if(/^CVE-\d{4}-\d+$/i.test(finding.ruleId||"")) values.push(finding.ruleId.toUpperCase());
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
          <p>{finding.scanner} rule {finding.ruleId}</p>
          <div className="identifierrow">{securityIdentifiers.map((id:any)=><span className="identifier" key={id}>{id}</span>)}{!securityIdentifiers.length&&<span className="identifier muted">No CVE/CWE mapping supplied by scanner</span>}</div>
        </div>
        <div>
          <button className="primary" disabled={busy} onClick={explain}>
            {busy ? "Loading AI recommendation…" : analysis ? "Regenerate AI recommendation" : "Explain with AI"}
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
            {members.map((member: any) => (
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
            <dt>Scanner</dt>
            <dd>{finding.scanner}</dd>
            <dt>Rule ID</dt>
            <dd>{finding.ruleId}</dd>
            <dt>Security IDs</dt>
            <dd>{securityIdentifiers.join(", ")||"Not supplied by scanner"}</dd>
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
                <small className="analysisstamp">Saved {new Date(analysis.createdAt).toLocaleString()}{analysis.reused ? " · reused" : ""}</small>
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
                {a.remediation.map((x: string) => (
                  <li>{x}</li>
                ))}
              </ol>
              <h4>Verification</h4>
              <ol>
                {a.verification.map((x: string) => (
                  <li>{x}</li>
                ))}
              </ol>
              <h4>Evidence citations</h4>
              <p>{a.citations.join(", ") || "None"}</p>
              <h4>Reference documents supplied</h4>
              {a.referenceDocuments?.length ? (
                <ul>
                  {a.referenceDocuments.map((document: any) => (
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
