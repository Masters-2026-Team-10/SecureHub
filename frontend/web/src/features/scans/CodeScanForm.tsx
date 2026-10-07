import type { RepositoryOption, ScanProfileInput } from "./scan.types";

export function CodeScanForm({
  form,
  repositories,
  onChange,
}: {
  form: ScanProfileInput;
  repositories: RepositoryOption[];
  onChange: (form: ScanProfileInput) => void;
}) {
  return (
    <label>
      Git repository
      <select
        value={form.repository_id}
        onChange={(event) =>
          onChange({ ...form, repository_id: event.target.value })
        }
      >
        <option value="">Select a connected repository</option>
        {repositories.map((repository) => (
          <option key={repository.id} value={repository.id}>
            {repository.name} — {repository.defaultBranch}
          </option>
        ))}
      </select>
      <small>
        Connect repositories under Sources before configuring this scan.
      </small>
    </label>
  );
}
