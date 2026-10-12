# Login and brand refinement

Focused presentation change. Authentication, session cookies, provider configuration, and post-login routing are unchanged. No backend or infrastructure files were edited.

Later pages follow this login look through the project skill [`.apm/skills/securehub-visual-design/SKILL.md`](../../../.apm/skills/securehub-visual-design/SKILL.md).

## Design rationale

Locked direction:

- **Composition:** desktop split with a photoreal operations-room photograph on the left only, then a vertically centered form. Mobile keeps the flat mark and one purpose line above the form; the photograph, live mark, journey, and trust line are omitted.
- **Message:** One slogan only — “Unified Hub For Modern Security”, italic Inter on a single row. Capability explanations, AI copy, and the conceptual-path disclaimer stay off the login screen.
- **Benefits:** Scan code, Test web applications, Review findings — title-only rows with photoreal 3D icons.
- **Journey:** Overview → Scans → Findings as a visual node path, no caption.
- **Mark:** photoreal hexagonal connection hub (machined metal + cobalt glass core), not a cartoon shield. Login uses the rendered mark with a light sheen; the sidebar stays the flat SVG. `prefers-reduced-motion: reduce` freezes the sheen.
- **Capability icons:** photoreal 3D objects — code brackets, glass globe, evidence stack — not Lucide strokes.
- **Typography:** Inter Variable remains the product sans (self-hosted OFL). It is the current enterprise SaaS default — used by Linear, Vercel, GitHub, and many security consoles — so the login scale was refined (32 / 24 / 14 / 13) instead of swapping the family mid-product. JetBrains Mono stays on code and IDs.
- **Rejected:** fake statistics, SOC 2 / ISO badges, SSO / signup / reset, remember-me, Three.js / WebGL, remote brand assets, the generic checkmark-shield, and the iridescent “ND” monogram from the reference set.

Refero and Context.dev MCP were unavailable (`NO_SUBSCRIPTION` / needs auth). The photograph and layout follow enterprise split-screen login patterns (dark brand column, restrained form, honest trust copy) rather than invented compliance marks.

## Fonts

| Face | Role | Why it stays |
|---|---|---|
| Inter Variable | UI sans | Current industry standard for dense SaaS; already licensed and self-hosted |
| JetBrains Mono Variable | Code / IDs | Distinct from Inter; already used in the console |

A more distinctive display face would only be justified for marketing pages, not the signed-in product.

## Before / after

| Viewport | Before | After |
|---|---|---|
| Desktop 1440×900 | [login-before-desktop.png](login-before-desktop.png) | [login-after-desktop.png](login-after-desktop.png) |
| Desktop light | — | [login-after-desktop-light.png](login-after-desktop-light.png) |
| Mobile 390×844 | [login-before-mobile.png](login-before-mobile.png) | [login-after-mobile.png](login-after-mobile.png) |

Login is pinned to a dark enterprise treatment so the photograph and glass cards stay readable. The signed-in console still follows the OS / user theme.

## Asset and bundle impact

Measured from `npm run build` in `frontend/web` after this slice.

| Asset | After |
|---|---|
| `index-*.css` | 44.70 kB (9.46 kB gzip) |
| `index-*.js` | 322.32 kB (99.41 kB gzip) |
| `login-story-*.jpg` | 219.13 kB photoreal empty SOC photograph, left panel only |
| Hex Nexus mark | Inline SVG + CSS 3D, no extra runtime |
| Fonts | Inter + JetBrains Mono WOFF2, self-hosted, unchanged |

No branding CDN, animation host, or extra runtime dependency. The form is interactive immediately; only the decorative mark and journey nodes animate.

## Hosting note (not implemented here)

The SPA still expects same-origin `/api` and the HttpOnly session cookie. CORS and cookie domain remain server/infrastructure concerns; they were not edited.

## Backend prerequisite (recorded, not built)

SSO, registration, and password reset remain unimplemented. The login form continues to use `GET /v1/auth/config` and `POST /v1/auth/login`. The help line states that SSO and password reset are not available in this workspace.
