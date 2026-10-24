import type { ButtonHTMLAttributes, ReactNode } from "react";

export function IconAction({
  label,
  tone = "default",
  children,
  className = "",
  ...props
}: {
  label: string;
  tone?: "default" | "danger";
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={["iconbutton", "ghost", tone, className]
        .filter(Boolean)
        .join(" ")}
      aria-label={label}
      title={label}
      {...props}
    >
      {children}
    </button>
  );
}
