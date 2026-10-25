# Login image originals

Full-resolution sources for the login page images. The app ships resized WebP copies from `frontend/web/src/assets/`. These originals are not imported or shipped.

| Original | Shipped as | Size shipped | WebP quality |
|---|---|---|---|
| `icon-sast.png`, `icon-dast.png`, `icon-findings.png` (256 px) | `*.webp` at 96 × 96 (2× the 48 px display size) | 2.5–3.8 KB each | 0.85 |
| `node-overview.png`, `node-scans.png`, `node-findings.png` (192 px) | `*.webp` at 88 × 88 (2× the 44 px display size) | 2.1–2.4 KB each | 0.85 |
| `login-story.jpg` (864 × 1152, 214 KB) | `login-story.webp`, same size | 43 KB | 0.80 |

Encoded with Chrome's WebP encoder (canvas `toBlob("image/webp", quality)`, high-quality smoothing) on 2026-10-13. No image-build dependency was added. To change an image, edit the original, re-encode at the same size and quality, and replace the `.webp` in `src/assets/`.
