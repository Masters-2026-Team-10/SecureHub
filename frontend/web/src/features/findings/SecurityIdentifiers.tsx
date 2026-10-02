import type { Finding } from "../../types/domain";

export function getSecurityIdentifiers(finding: Partial<Finding>): string[] {
  const evidence = finding.evidence ?? {};
  const values: string[] = [];
  const add = (prefix: string, value: unknown) => {
    const candidates = Array.isArray(value) ? value : [value];
    candidates.filter(Boolean).forEach((candidate) => {
      const text = String(candidate).toUpperCase();
      values.push(text.startsWith(`${prefix}-`) ? text : `${prefix}-${text}`);
    });
  };
  add("CVE", evidence.cve ?? evidence.cves);
  add("CWE", evidence.cweId ?? evidence.cwe);
  add("WASC", evidence.wascId);
  add("OWASP", evidence.owasp);
  if (/^CVE-\d{4}-\d+$/i.test(finding.ruleId ?? ""))
    values.push(finding.ruleId!.toUpperCase());
  return [...new Set(values)].slice(0, 4);
}

export function SecurityIdentifiers({
  finding,
}: {
  finding: Partial<Finding>;
}) {
  const identifiers = getSecurityIdentifiers(finding);
  if (!identifiers.length) return null;
  return (
    <span className="identifierrow" aria-label="Security identifiers">
      {identifiers.map((identifier) => (
        <span className="identifier" key={identifier}>
          {identifier}
        </span>
      ))}
    </span>
  );
}
