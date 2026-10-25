import lockupSvg from "../assets/brand/securehub-lockup.svg";
import markSvg from "../assets/brand/securehub-mark.svg";

// Supplied SH shield artwork, used as-is: navy #1f2d5c + cobalt #2563eb.
// Never recolour it and only place it on light surfaces.
const ARTWORK = {
  lockup: { src: lockupSvg, width: 2569, height: 764 },
  mark: { src: markSvg, width: 668, height: 764 },
} as const;

export function BrandLogo({
  variant,
  height,
  className = "",
  loading,
}: {
  variant: keyof typeof ARTWORK;
  height: number;
  className?: string;
  /** "lazy" defers a logo that starts hidden (for example the collapsed-rail mark). */
  loading?: "lazy" | "eager";
}) {
  const art = ARTWORK[variant];
  return (
    <img
      className={`brand-logo brand-logo-${variant} ${className}`.trim()}
      src={art.src}
      alt={variant === "lockup" ? "SecureHub" : ""}
      width={Math.round((height * art.width) / art.height)}
      height={height}
      decoding="async"
      loading={loading}
    />
  );
}
