# Login source measurements

Read only when implementing or matching login chrome. The skill body is the rule set.

## Lockup

| Token | Value |
|---|---|
| Login logo | `BrandLogo variant="lockup" height={56}`, 32px (`--space-8`) below at the top of the white form panel |
| Sidebar logo | `BrandLogo variant="lockup" height={32}`; collapsed: `variant="mark"` |
| Logo colours | navy `#1f2d5c` + cobalt `#2563eb`, fixed |
| Slogan | `Unified Hub For Modern Security` |
| Slogan type | italic Inter, 20–26px, weight 650, tracking `-0.03em`, `white-space: nowrap`, `text-align: center` |

## Surfaces

| Token | Value |
|---|---|
| Login form panel | `var(--surface)` white; heading `var(--accent-strong)`; help text `var(--text-2)` |
| Photo overlay | navy `rgb(31 45 92 / 0.3–0.72)` gradients over `login-story.jpg` |
| Glass panel (on photo) | `rgb(31 45 92 / 0.6)`, blur 20px, radius 16px, border `rgb(255 255 255 / 0.16)` |
| Capability row | `rgb(255 255 255 / 0.1)`, radius 12px, 10×12 padding |
| Fields | default light field, focus `var(--focus)` |
| Primary | `var(--accent)` `#2563eb` → hover `var(--accent-hover)` `#1d4ed8` |

## Local assets

All under `frontend/web/src/assets/`:

- `login-story.jpg` — left panel only
- `brand/securehub-lockup.svg`, `brand/securehub-mark.svg` — the supplied SH shield artwork, unchanged
- `icon-sast.png`, `icon-dast.png`, `icon-findings.png`
- `node-overview.png`, `node-scans.png`, `node-findings.png`

Do not reintroduce deleted studio-floor JPGs or cartoon orbit SVGs.

## Auth (unchanged)

`GET /v1/auth/config` + `POST /v1/auth/login`. Cookie session. No invented auth UI.
