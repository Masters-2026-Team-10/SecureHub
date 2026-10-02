import { useRef } from "react";

export interface TabsProps<T extends string> {
  label: string;
  tabs: readonly T[];
  active: T;
  onChange: (tab: T) => void;
  panelId?: (tab: T) => string;
}

export function Tabs<T extends string>({
  label,
  tabs,
  active,
  onChange,
  panelId,
}: TabsProps<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    buttons.current[next]?.focus();
    onChange(tabs[next]);
  };
  return (
    <div className="viewtabs" role="tablist" aria-label={label}>
      {tabs.map((tab, index) => (
        <button
          key={tab}
          ref={(button) => {
            buttons.current[index] = button;
          }}
          type="button"
          role="tab"
          aria-selected={active === tab}
          aria-controls={panelId?.(tab)}
          tabIndex={active === tab ? 0 : -1}
          onKeyDown={(event) => onKeyDown(event, index)}
          className={active === tab ? "active" : ""}
          onClick={() => onChange(tab)}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}
