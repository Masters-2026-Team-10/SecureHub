import { useState } from "react";
import { Tabs } from "../../components/Tabs";
import type { AiGovernance, AiGuardrailSettings } from "./ai.types";

export function Guardrails({
  settings,
  governance,
}: {
  settings: AiGuardrailSettings;
  governance: AiGovernance;
}) {
  // Guardrails are configured by the administrator in .env; this page only reports them.
  const form = settings;
  const [tab, setTab] = useState("Controls");
  const protections = [
    form.redactSecrets,
    form.redactPii,
    form.requireHumanReview,
  ].filter(Boolean).length;
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>AI guardrails</h1>
          <p>Evidence boundaries and human oversight.</p>
        </div>
        <div className="trustscore">
          <b>{protections}/3</b> <span>protections active</span>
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
          <div className="policyline">
            <span>Redact likely credentials before analysis</span>
            <b>{form.redactSecrets ? "On" : "Off"}</b>
          </div>
          <div className="policyline">
            <span>Redact email addresses and IP addresses</span>
            <b>{form.redactPii ? "On" : "Off"}</b>
          </div>
          <div className="policyline">
            <span>Require human review before accepting AI conclusions</span>
            <b>{form.requireHumanReview ? "On" : "Off"}</b>
          </div>
          <div className="policyline">
            <span>Maximum findings per request</span>
            <b>{form.maxFindings ?? 50}</b>
          </div>
          <div className="policyline">
            <span>Reference characters per document</span>
            <b>{(form.maxReferenceChars ?? 3000).toLocaleString()}</b>
          </div>
          <div className="policyline">
            <span>Minimum AI confidence</span>
            <b>{form.minConfidence ?? 0.6}</b>
          </div>
          <p className="cellsub">Set by the administrator on the server.</p>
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
            <h3>AI provider</h3>
            {(governance?.aiInventory?.providers || []).map((p) => {
              const inUse = p.id === governance?.aiInventory?.selected;
              return (
                <div className="policyline" key={p.id}>
                  <span>
                    {p.name}
                    <small className="cellsub">{p.model}</small>
                  </span>
                  <b>
                    <span
                      className={
                        "pill " + (inUse || p.configured ? "green" : "gray")
                      }
                    >
                      {inUse
                        ? "In use"
                        : p.configured
                          ? "Configured"
                          : "Unavailable"}
                    </span>
                  </b>
                </div>
              );
            })}
            <p className="cellsub">
              Set by the administrator on the server. Credentials remain
              server-side.
            </p>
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
