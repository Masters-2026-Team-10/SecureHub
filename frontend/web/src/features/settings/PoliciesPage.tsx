import { ShieldCheck } from "lucide-react";

export function Policies() {
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Policies</h1>
          <p>Controls enforced before a target can be scanned.</p>
        </div>
      </div>
      <div className="policygrid">
        <Policy
          title="Approved source policy"
          state="Enforced"
          text="Only project-registered public GitHub repositories or controlled fixtures can be scanned."
        />
        <Policy
          title="DAST target authorization"
          state="Enforced"
          text="Only the isolated vulnerable-web fixture is authorized in local mode."
        />
        <Policy
          title="Repository execution"
          state="Enforced"
          text="Install, build, test, and repository hook scripts are never executed."
        />
        <Policy
          title="Active production DAST"
          state="Disabled"
          text="Active scanning and arbitrary production targets are disabled."
        />
        <Policy
          title="AI write access"
          state="Disabled"
          text="AI tools cannot modify source, triage findings, approve targets, or start scans."
        />
        <Policy
          title="Hosted worker isolation"
          state="Required"
          text="Stronger workload and egress isolation is required before public multi-tenancy."
        />
      </div>
    </>
  );
}
const Policy = ({
  title,
  state,
  text,
}: {
  title: string;
  state: string;
  text: string;
}) => (
  <section className="card policy">
    <span className={state === "Enforced" ? "pill green" : "pill amber"}>
      {state}
    </span>
    <h3>
      <ShieldCheck size={16} aria-hidden="true" className="policyicon" />
      {title}
    </h3>
    <p>{text}</p>
  </section>
);
