import type { ScanProfileInput } from "./scan.types";

export function WebsiteScanForm({
  form,
  onChange,
}: {
  form: ScanProfileInput;
  onChange: (form: ScanProfileInput) => void;
}) {
  return (
    <>
      <label>
        Website URL
        <input
          type="url"
          value={form.target_url}
          onChange={(event) =>
            onChange({ ...form, target_url: event.target.value })
          }
          placeholder="https://your-authorized-site.example"
        />
        <small>
          Public HTTPS only. For the local Docker test site, use{" "}
          <code>http://vulnerable-web:3000</code>. Other private targets,
          credentials, fragments, and custom ports are blocked.
        </small>
      </label>
      <label className="authorization">
        <input
          type="checkbox"
          checked={form.authorization_confirmed}
          onChange={(event) =>
            onChange({ ...form, authorization_confirmed: event.target.checked })
          }
        />
        <span>
          I confirm that I own this website or have explicit permission to
          perform security testing.
        </span>
      </label>
    </>
  );
}
