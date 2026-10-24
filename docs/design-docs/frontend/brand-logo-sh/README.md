# SecureHub mark: "SH Shield"

![Variants: light on white, light on transparent, original](preview.png)

The SH shield logo the team supplied, with the wordmark set as one word, **SecureHub**, to match the product name. It is rebuilt as **vector artwork**. The white background is removed, and it is recoloured to SecureHub's design tokens (`frontend/web/src/styles/tokens.css`).

The supplied file was a 1024 px raster, so the shield was only about 160 px tall. Each colour was traced into smooth Bézier outlines. The SVGs therefore stay sharp at any size, and every PNG here is rendered from those outlines, not upscaled.

## Variants

| Variant | Colours | Use on |
|---|---|---|
| `light` | Navy `#1f2d5c` (`--accent-strong`) and cobalt `#2563eb` (`--accent`) | **The only logo in use.** Always on a light surface. The app ships these exact files as `frontend/web/src/assets/brand/securehub-lockup.svg` and `securehub-mark.svg`. |
| `original` | Navy `#0a2c4e` and cyan `#06b2d2` | Reference only. Cyan is not part of the SecureHub palette. |

There is no dark variant: SecureHub has one light theme, and the logo colours never change.

## Files (all with transparent backgrounds)

| File | Size |
|---|---|
| `securehub-lockup-<variant>.svg` | Vector shield and "SecureHub" wordmark. Preferred for web and print. |
| `securehub-lockup-<variant>.png` | 4000 × 1190 |
| `securehub-lockup-<variant>-2000.png`, `-1000.png` | 2000 and 1000 px wide |
| `securehub-mark-<variant>.svg` | Vector shield only |
| `securehub-mark-<variant>.png` | 1791 × 2048 |
| `securehub-mark-<variant>-{1024,512,256,128,64}.png` | Height in px (app icons, favicons) |

In the frontend, prefer the SVG. Use the PNG closest to the size you display, rather than scaling a small PNG up.

## Notes

- **Wordmark spacing:** the supplied artwork read "Secure Hub". `build.mjs` closes the word space so the gap before "H" matches the letter spacing in "Secure" (shift 87 units in the 4× trace).
- **Regenerating:** the scripts are in `source/`: `process.mjs` removes the background and upscales, `vectorize.mjs` traces each colour with `potrace`, and `build.mjs` writes the SVGs and renders the PNGs. They need `upng-js`, `potrace@2.1.8`, and Playwright.
- **Clearance:** shield-plus-monogram logos are common. Run a reverse image search and a trademark search (Nice classes 9 and 42) before public use.
