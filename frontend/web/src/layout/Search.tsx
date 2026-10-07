import type { Finding, Project, Scan } from "../types/domain";

export type SearchResult =
  | { item: Project; type: "Project"; label: string; detail?: string }
  | { item: Scan; type: "Scan"; label: string; detail?: string }
  | { item: Finding; type: "Finding"; label: string; detail?: string };
export function Search({
  value,
  results,
  open,
  onChange,
  onOpen,
  onClose,
  onSelect,
}: {
  value: string;
  results: SearchResult[];
  open: boolean;
  onChange: (value: string) => void;
  onOpen: () => void;
  onClose: () => void;
  onSelect: (result: SearchResult) => void;
}) {
  return (
    <div className="search searchbox">
      ⌕
      <input
        aria-label="Search SecureHub"
        value={value}
        onFocus={onOpen}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
          if (event.key === "Enter" && results[0]) onSelect(results[0]);
        }}
        placeholder="Search projects, scans, findings…"
      />
      {open && value.trim().length >= 2 && (
        <div className="searchresults">
          {results.length ? (
            results.map((result) => (
              <button
                key={`${result.type}-${result.item.id}`}
                onClick={() => onSelect(result)}
              >
                <span>{result.type}</span>
                <b>{result.label}</b>
                {result.detail && <small>{result.detail}</small>}
              </button>
            ))
          ) : (
            <div className="empty">No matching results.</div>
          )}
        </div>
      )}
    </div>
  );
}
