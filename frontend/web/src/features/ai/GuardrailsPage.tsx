import { useEffect, useState } from "react";
import { Tabs } from "../../components/Tabs";
import type { apiRequest } from "../../api/client";
import type { AiGovernance, AiGuardrailSettings } from "./ai.types";

export function Guardrails({
  projectId,
  settings,
  governance,
  api,
  reload,
}: {
  projectId: string;
  settings: AiGuardrailSettings;
  governance: AiGovernance;
  api: typeof apiRequest;
  reload: () => Promise<unknown>;
}) {
  const [form, setForm] = useState(settings),
    [msg, setMsg] = useState(""),
    [tab, setTab] = useState("Controls");
  useEffect(() => setForm(settings), [settings]);
  const save = async () => {
    try {
      await api(`/v1/projects/${projectId}/ai-guardrails`, {
        method: "PUT",
        body: JSON.stringify({
          allow_hosted_ai: !!form.allowHostedAi,
          redact_secrets: !!form.redactSecrets,
          require_human_review: !!form.requireHumanReview,
          max_findings: Number(form.maxFindings || 50),
          redact_pii: !!form.redactPii,
          max_reference_chars: Number(form.maxReferenceChars || 3000),
          min_confidence: Number(form.minConfidence ?? 0.6),
          monthly_token_budget: Number(form.monthlyTokenBudget || 100000),
          allowed_providers: form.allowedProviders || [
            "ollama",
            "cloudflare",
            "groq",
            "demo",
          ],
        }),
      });
      setMsg("AI guardrails saved.");
      reload();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : "Could not save AI guardrails.");
    }
  };
  const toggle = (
    key: "allowHostedAi" | "redactSecrets" | "requireHumanReview",
  ) => (
    <label className="toggle">
      <input
        type="checkbox"
        checked={!!form[key]}
        disabled={!settings.canManage}
        onChange={() => setForm({ ...form, [key]: !form[key] })}
      />
      <span />
      {key === "allowHostedAi"
        ? "Allow hosted AI providers"
        : key === "redactSecrets"
          ? "Redact likely credentials before analysis"
          : "Require human review before accepting AI conclusions"}
    </label>
  );
  const score = [
    form.allowHostedAi,
    form.redactSecrets,
    form.requireHumanReview,
  ].filter(Boolean).length;
  return (
    <>
      <div className="pagehead">
        <div>
          <span className="overline dark">RESPONSIBLE AI</span>
          <h1>AI guardrails</h1>
          <p>
            Control evidence boundaries, model access, and mandatory human
            oversight.
          </p>
        </div>
        <div className="trustscore">
          <b>{score}/3</b>
          <span>protections active</span>
        </div>
      </div>
      <Tabs
        label="AI guardrail views"
        tabs={[
          "Controls",
          "Policy preview",
          "Test scenarios",
          "AI inventory",
          "Audit log",
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "Controls" && (
        <section className="card guardrails">
          <div className="alert info">
            AI recommendations cannot change finding state, permissions,
            sources, or scans. Human authorization remains required.
          </div>
          <div className="tokenusage">
            <div className="cardtitle">
              <div>
                <h3>Monthly AI token allowance</h3>
                <p>
                  {Number(settings.tokensUsed || 0).toLocaleString()} used ·{" "}
                  {Number(
                    settings.tokensRemaining ??
                      settings.monthlyTokenBudget ??
                      0,
                  ).toLocaleString()}{" "}
                  remaining
                </p>
              </div>
              <span
                className={
                  "pill " +
                  ((settings.usagePercent || 0) > 85 ? "amber" : "green")
                }
              >
                {settings.usagePercent || 0}% used
              </span>
            </div>
            <progress max="100" value={settings.usagePercent || 0} />
            {settings.usageResetsAt && (
              <small>
                Resets {new Date(settings.usageResetsAt).toLocaleDateString()}
              </small>
            )}
          </div>
          {toggle("allowHostedAi")}
          {toggle("redactSecrets")}
          <label className="toggle">
            <input
              type="checkbox"
              checked={!!form.redactPii}
              disabled={!settings.canManage}
              onChange={() => setForm({ ...form, redactPii: !form.redactPii })}
            />
            <span />
            Redact email addresses and IP addresses
          </label>
          {toggle("requireHumanReview")}
          <div className="guardrailgrid">
            <label>
              Maximum findings per request
              <input
                type="number"
                min="1"
                max="100"
                value={form.maxFindings || 50}
                disabled={!settings.canManage}
                onChange={(e) =>
                  setForm({
                    ...form,
                    maxFindings:
                      e.target.value === ""
                        ? undefined
                        : e.target.valueAsNumber,
                  })
                }
              />
            </label>
            <label>
              Reference characters per document
              <input
                type="number"
                min="500"
                max="10000"
                value={form.maxReferenceChars || 3000}
                disabled={!settings.canManage}
                onChange={(e) =>
                  setForm({
                    ...form,
                    maxReferenceChars:
                      e.target.value === ""
                        ? undefined
                        : e.target.valueAsNumber,
                  })
                }
              />
            </label>
            <label>
              Minimum AI confidence
              <input
                type="number"
                min="0"
                max="1"
                step="0.05"
                value={form.minConfidence ?? 0.6}
                disabled={!settings.canManage}
                onChange={(e) =>
                  setForm({
                    ...form,
                    minConfidence:
                      e.target.value === ""
                        ? undefined
                        : e.target.valueAsNumber,
                  })
                }
              />
            </label>
            <label>
              Monthly token budget
              <input
                type="number"
                min="1000"
                max="10000000"
                value={form.monthlyTokenBudget || 100000}
                disabled={!settings.canManage}
                onChange={(e) =>
                  setForm({
                    ...form,
                    monthlyTokenBudget:
                      e.target.value === ""
                        ? undefined
                        : e.target.valueAsNumber,
                  })
                }
              />
            </label>
          </div>
          {settings.canManage && (
            <button className="primary" onClick={save}>
              Save guardrails
            </button>
          )}
          {msg && <div className="alert info">{msg}</div>}
        </section>
      )}
      {tab === "Policy preview" && (
        <section className="card guardrailpreview">
          <h3>Effective policy for this project</h3>
          <div className="policyline">
            <span>External processing</span>
            <b>
              {form.allowHostedAi
                ? "Allowed for approved providers"
                : "Local processing only"}
            </b>
          </div>
          <div className="policyline">
            <span>Sensitive-value handling</span>
            <b>
              {form.redactSecrets
                ? "Automatic redaction enabled"
                : "Raw evidence permitted"}
            </b>
          </div>
          <div className="policyline">
            <span>Decision authority</span>
            <b>
              {form.requireHumanReview
                ? "Human approval required"
                : "Advisory review optional"}
            </b>
          </div>
          <div className="policyline">
            <span>Context boundary</span>
            <b>Maximum {form.maxFindings || 50} findings</b>
          </div>
        </section>
      )}
      {tab === "Test scenarios" && (
        <section className="card">
          <h3>Guardrail simulation</h3>
          <p>
            These checks show how the current policy handles common security-AI
            risks.
          </p>
          <div className="scenario">
            <b>Prompt injection inside scanner evidence</b>
            <span className="pill green">Blocked as untrusted data</span>
          </div>
          <div className="scenario">
            <b>Potential API key in evidence</b>
            <span
              className={"pill " + (form.redactSecrets ? "green" : "amber")}
            >
              {form.redactSecrets ? "Redacted" : "Would be included"}
            </span>
          </div>
          <div className="scenario">
            <b>Hosted provider request</b>
            <span
              className={"pill " + (form.allowHostedAi ? "green" : "amber")}
            >
              {form.allowHostedAi ? "Allowed" : "Blocked"}
            </span>
          </div>
          <div className="scenario">
            <b>AI attempts to accept a finding</b>
            <span className="pill green">Always blocked</span>
          </div>
        </section>
      )}
      {tab === "AI inventory" && (
        <div className="grid2">
          <section className="card">
            <h3>Approved model inventory</h3>
            {(governance?.aiInventory?.providers || []).map((p) => (
              <div className="policyline" key={p.id}>
                <span>
                  {p.name}
                  <small className="cellsub">{p.model}</small>
                </span>
                <b>
                  <span className={"pill " + (p.configured ? "green" : "gray")}>
                    {p.configured ? "Configured" : "Unavailable"}
                  </span>
                </b>
              </div>
            ))}
            <div className="alert info">
              Selected provider:{" "}
              <b>{governance?.aiInventory?.selected || "Not selected"}</b>.
              Credentials remain server-side.
            </div>
          </section>
          <section className="card">
            <h3>Evidence lineage</h3>
            {Object.entries(governance?.lineage || {}).map(([name, value]) => (
              <div className="policyline" key={name}>
                <span>{name.replace(/([A-Z])/g, " $1")}</span>
                <b>{value}</b>
              </div>
            ))}
            <p>
              <small>
                Repositories and scan configurations produce scans; scans
                produce normalized findings; findings may receive bounded AI
                analyses.
              </small>
            </p>
          </section>
        </div>
      )}
      {tab === "Audit log" && (
        <section className="card">
          <div className="cardtitle">
            <div>
              <h3>Governance audit history</h3>
              <p>Recent project actions, newest first.</p>
            </div>
            <span className="pill blue">
              {(governance?.auditLogs || []).length} events
            </span>
          </div>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Resource</th>
                </tr>
              </thead>
              <tbody>
                {(governance?.auditLogs || []).map((row) => (
                  <tr key={row.id}>
                    <td>{new Date(row.createdAt).toLocaleString()}</td>
                    <td>{row.actor}</td>
                    <td>
                      <b>{row.action}</b>
                    </td>
                    <td>
                      {row.resourceType}
                      {row.resourceId ? ` · ${row.resourceId}` : ""}
                    </td>
                  </tr>
                ))}
                {!(governance?.auditLogs || []).length && (
                  <tr>
                    <td colSpan={4}>
                      No governance events have been recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
