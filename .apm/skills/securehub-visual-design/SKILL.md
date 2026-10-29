---
name: securehub-visual-design
description: Applies SecureHub's login-established visual system (SH shield logo in fixed navy and cobalt, one light theme, Inter, low-density honest copy) to later frontend pages. Use when designing, restyling, reviewing, or implementing login, brand, shell, or any SecureHub web page so it matches the login design.
---

# SecureHub visual design

The login page is the visual source of truth. Later pages inherit its brand, type, colour, density, and honesty — not a second look.

Read this skill before changing UI. Implementation lives in `frontend/web`. Engineering constraints stay in `securehub-engineering-standards`. For measured tokens and file paths, see [login-source.md](login-source.md).

## Source files

- `frontend/web/src/auth/LoginPage.tsx` — composition and copy
- `frontend/web/src/components/BrandLogo.tsx` — the supplied SH shield artwork (`assets/brand/securehub-lockup.svg`, `securehub-mark.svg`)
- `frontend/web/src/styles/shell.css` — login split, photo panel, fields, sidebar logo
- `frontend/web/src/styles/tokens.css` — product tokens
- `frontend/web/src/styles/fonts.css` — Inter roman + italic, JetBrains Mono
- `docs/design-docs/frontend/login-brand/README.md`

## Brand (every page)

- Logo: the supplied SH shield (`docs/design-docs/frontend/brand-logo-sh/`). Its colours are fixed: navy `#1f2d5c` and cobalt `#2563eb`. **Never recolour it**, never add a dark variant, and never place it on a dark surface.
- One logo only: `<BrandLogo variant="lockup" | "mark" height={…} />`, rendering the SVG files unchanged as `<img>` with explicit size. Do not draw a second logo, inline its paths, or add a separate "SecureHub" text beside it (the lockup carries the wordmark).
- Lockup (shield + wordmark): login form panel (56px tall, 32px space below) and the expanded sidebar (32px). Mark (shield only): collapsed sidebar. Favicon: `public/favicon.svg` (shield on a white rounded square); `public/apple-touch-icon.png`.
- No plate, halo, glow, drop-shadow, or animation on the logo.
- Assets: local files only. No remote brand CDNs.

## Typography

- UI: Inter Variable. Code and IDs: JetBrains Mono Variable. Do not add a display family.
- Slogan (login only), verbatim: `Unified Hub For Modern Security`
- Slogan type: italic Inter, left-aligned, two lines (`Unified Hub` white / `For Modern Security` cobalt-200→400 gradient), 36–60px, weight 700, tracking about `-0.035em`, on the navy photo panel.
- Use the real italic `@font-face` in `fonts.css`. Do not fake slant.
- Product headings: 22–24px / 600–700 / tight tracking. Body 14px. Meta and help 13px.

## Colour and chrome

- **One light theme.** `:root { color-scheme: light; }`. No dark or system theme, no theme switch, no `light-dark()`, `prefers-color-scheme` or `data-theme` rules. The app stays light when the OS is in dark mode.
- Brand colours come from the logo: navy `#1f2d5c` (`--accent-strong`: login heading, brand emphasis) and cobalt `#2563eb` (`--accent`, `--focus`: primary actions, links, focus).
- Accent tints use the cobalt scale only: 50 `#eff6ff` (`--accent-soft`), 100 `#dbeafe` (`--accent-soft-hover`), 200 `#bfdbfe` (`--accent-border`), 700 `#1d4ed8` (`--accent-hover`, `--accent-text`). Do not add other blues.
- Status colours (`--sev-*`, `--danger-*`, `--warning-*`, `--success-*`, `--info-*`) stay distinct from the brand.
- Surfaces: white `--surface` on `--bg` `#f4f6fb`, 1px `--border`, 10–16px radii.
- Primary button: `var(--accent)`, hover `var(--accent-hover)`, 14px / 500, min-height 40px. Full width on auth.
- Fields: visible label, leading Lucide icon, light field, focus border `var(--focus)`.
- Text contrast ≥ 4.5:1 (navy on white 13.2:1, cobalt on white 5.2:1, white on cobalt 5.2:1).

## Copy

- One purpose line, then stop. No capability paragraphs, no AI explainers, no “conceptual path” disclaimers on chrome.
- Feature rows are titles only. Icons carry meaning.
- Honest trust only: workspace-granted accounts, HttpOnly cookie, project-scoped scans.
- Never SOC 2, ISO, fake SSO, or invented statistics.
- Form help may state missing backend features (SSO, password reset) as facts, not as marketing.

## Login-only — do not copy onto console pages

- Photoreal SOC photograph on the left (`login-story.jpg`) under a brand-navy `#1f2d5c` overlay, with white slogan and capability rows. No logo on the photo.
- Title-only capability rows with Lucide icons in small cobalt tiles (`CodeXml`, `Globe`, `FileSearch`); no photoreal or 3D icons.
- Overview → Scans → Findings as three linked pills with Lucide icons, no caption.
- Below 1024px: hide the photo panel (story, journey, trust line). Lockup + form only.

## How later pages inherit

1. Same logo, Inter, navy/cobalt palette, and token radii/spacing.
2. Same copy density: heading + one short support line. Put explanations in the working view, not the chrome.
3. Same field, button, and card language on Scans, Settings, and create-project forms.
4. Operational screens stay data-first: no SOC photo, no looping decoration, no new 3D scenes. Lucide is fine for console actions; keep the SH shield for brand lockups.
5. Workspace IA stays Overview, Scans, Findings, Settings. Do not invent navigation or endpoints.

## Never

- Tailwind, a new router, a second HTTP client, or a global store.
- Fake SSO / SAML / remember-me, or a fake signup or forgot-password flow — sign-up and password reset are real Cognito flows only (`SignUpForm`, `PasswordResetForm`), shown only when the workspace config enables them.
- Compliance badges, stock “enterprise” stats, cartoon orbit logos.
- Replacing Inter or the SH shield logo, recolouring it, or adding a dark theme or theme switch.

## Verify

Check the desktop login split and the mobile form-only layout, with the OS in dark mode as well: nothing may turn dark. Sample the logo pixels: solid pixels are only `#1f2d5c` and `#2563eb`. Confirm text contrast on the navy photo panel. One screenshot is not a pass.
