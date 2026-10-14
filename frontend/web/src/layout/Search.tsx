import { Fragment, useEffect, useRef, useState } from "react";
import { Search as SearchIcon } from "lucide-react";
import type { Finding, Project, Scan } from "../types/domain";

export type SearchResult =
  | { item: Project; type: "Project"; label: string; detail?: string }
  | { item: Scan; type: "Scan"; label: string; detail?: string }
  | { item: Finding; type: "Finding"; label: string; detail?: string };

const RESULTS_ID = "securehub-search-results";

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
  const input = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const index = Math.max(0, Math.min(activeIndex, results.length - 1));
  const expanded = open && value.trim().length >= 2;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpen();
        input.current?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [onOpen, onClose]);
  return (
    <div className="search searchbox" ref={container}>
      <SearchIcon className="search-icon" size={16} aria-hidden="true" />
      <input
        ref={input}
        aria-label="Search SecureHub"
        role="combobox"
        aria-autocomplete="list"
        aria-controls={expanded ? RESULTS_ID : undefined}
        aria-expanded={expanded}
        aria-activedescendant={
          expanded && results[index] ? `search-result-${index}` : undefined
        }
        value={value}
        onFocus={onOpen}
        onChange={(event) => {
          setActiveIndex(0);
          onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
          if (
            (event.key === "ArrowDown" || event.key === "ArrowUp") &&
            results.length
          ) {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActiveIndex((index + step + results.length) % results.length);
          }
          if (event.key === "Enter" && expanded && results[index]) {
            event.preventDefault();
            onSelect(results[index]);
          }
        }}
        placeholder="Search projects, scans, findings…"
      />
      <kbd className="search-hint">⌘K</kbd>
      {expanded && (
        <div
          className="searchresults"
          id={RESULTS_ID}
          role="listbox"
          aria-label="Search results"
        >
          {results.length ? (
            results.map((result, itemIndex) => (
              <Fragment key={`${result.type}-${result.item.id}`}>
                {(itemIndex === 0 ||
                  results[itemIndex - 1].type !== result.type) && (
                  <div className="searchgroup">{result.type}s</div>
                )}
                <button
                  id={`search-result-${itemIndex}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={index === itemIndex}
                  className={index === itemIndex ? "is-active" : undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onSelect(result)}
                >
                  <b>{result.label}</b>
                  {result.detail && <small>{result.detail}</small>}
                </button>
              </Fragment>
            ))
          ) : (
            <div className="empty" role="status">
              No matching results.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
