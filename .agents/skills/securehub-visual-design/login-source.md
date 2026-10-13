# Login source measurements

Read only when implementing or matching login chrome. The skill body is the rule set.

## Lockup

| Token | Value |
|---|---|
| Login logo | `BrandLogo variant="lockup" height={56}`, 32px (`--space-8`) below at the top of the white form panel |
| Sidebar logo | `BrandLogo variant="lockup" height={32}`; collapsed: `variant="mark"` |
| Logo colours | navy `#1f2d5c` + cobalt `#2563eb`, fixed |
| Slogan | `Unified Hub For Modern Security` |
| Slogan type | italic Inter, `clamp(36px, 3.6vw, 60px)`, weight 700, tracking `-0.035em`, left-aligned; second line `For Modern Security` nowrap with `#bfdbfe`→`#60a5fa` gradient |

## Surfaces

| Token | Value |
|---|---|
| Login form panel | `var(--surface)` white; heading `var(--accent-strong)`; help text `var(--text-2)` |
| Photo overlay | navy `rgb(31 45 92 / 0.3–0.72)` gradients over `login-story.jpg` |
| Hero | no glass panel; left-aligned, max 640px, 32px gaps |
| Capability row | `rgb(31 45 92 / 0.55)`, blur 12px, radius 12px, 10×12 padding; 36px icon tile `rgb(37 99 235 / 0.28)` |
| Journey pill | `rgb(31 45 92 / 0.45)`, radius 999px, 1px cobalt-300 connectors |
| Fields | default light field, focus `var(--focus)` |
| Primary | `var(--accent)` `#2563eb` → hover `var(--accent-hover)` `#1d4ed8` |

## Local assets

All under `frontend/web/src/assets/`:

- `login-story.webp` — left panel only
- `brand/securehub-lockup.svg`, `brand/securehub-mark.svg` — the supplied SH shield artwork, unchanged
- Capability and journey icons are Lucide components, not image files

Do not reintroduce deleted studio-floor JPGs or cartoon orbit SVGs.

## Auth (unchanged)

`GET /v1/auth/config` + `POST /v1/auth/login`. Cookie session. No invented auth UI.
