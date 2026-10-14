// usage: node process.mjs <in.png> <outDir> <playwright>
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const UPNG = require("upng-js");
const [inp, out, pw] = process.argv.slice(2);
const { chromium } = require(pw);
fs.mkdirSync(out, { recursive: true });

const im = UPNG.decode(fs.readFileSync(inp));
const src = new Uint8Array(UPNG.toRGBA8(im)[0]);
const W = im.width, H = im.height;
const NAVY = [10, 44, 78], CYAN = [6, 178, 210];

// Unmix each pixel against the white page: alpha = ink coverage, cls = which ink.
const alpha = new Float32Array(W * H), cls = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) {
  const c = [src[i * 4], src[i * 4 + 1], src[i * 4 + 2]];
  let best = 1e9;
  [NAVY, CYAN].forEach((k, ki) => {
    const d = k.map((v) => 255 - v), e = c.map((v) => 255 - v);
    let a = (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2);
    a = Math.min(1, Math.max(0, a));
    const r = e.reduce((s, v, j) => s + (v - a * d[j]) ** 2, 0);
    if (r < best) { best = r; alpha[i] = a; cls[i] = ki; }
  });
  if (alpha[i] < 0.05) alpha[i] = 0;
}

// Crop regions: whole lockup, and the shield alone (text starts right of the shield).
let bx0 = W, by0 = H, bx1 = 0, by1 = 0, sx1 = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (alpha[y * W + x] > 0.1) {
  bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y);
}
// shield ends at the first run of 12+ empty columns (the gap inside the shield is narrower)
for (let x = bx0, run = 0; x < bx1; x++) {
  let any = false; for (let y = by0; y <= by1; y++) if (alpha[y * W + x] > 0.1) { any = true; break; }
  run = any ? 0 : run + 1;
  if (run === 12) { sx1 = x - 11; break; }
}
console.log("lockup", bx0, by0, bx1, by1, "shield ends", sx1);

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function layer(colors, x0, y0, x1, y1, pad) {
  const w = x1 - x0 + 1 + pad * 2, h = y1 - y0 + 1 + pad * 2, o = new Uint8Array(w * h * 4);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * W + x, j = ((y - y0 + pad) * w + (x - x0 + pad)) * 4, c = colors[cls[i]];
    o[j] = c[0]; o[j + 1] = c[1]; o[j + 2] = c[2]; o[j + 3] = Math.round(alpha[i] * 255);
  }
  return { w, h, buf: Buffer.from(UPNG.encode([o.buffer], w, h, 0)) };
}

const variants = {
  original: [NAVY, CYAN],
  light: [hex("#1f2d5c"), hex("#2563eb")],  // --accent-strong (light) + --accent
};
const shieldFile = sx1 > 0;
const browser = await chromium.launch();
const page = await browser.newPage();
const SCALE = 4;
for (const [name, colors] of Object.entries(variants)) {
  for (const [kind, box] of [["lockup", [bx0, by0, bx1, by1]], ["mark", [bx0, by0, sx1 - 1, by1]]]) {
    if (kind === "mark" && !shieldFile) continue;
    const L = layer(colors, ...box, 2);
    // upscale with high-quality smoothing, then tighten the alpha edge so flat shapes stay crisp
    const png = await page.evaluate(async ({ uri, w, h, S, rgb }) => {
      const img = new Image(); img.src = uri; await img.decode();
      const c = document.createElement("canvas"); c.width = w * S; c.height = h * S;
      const g = c.getContext("2d"); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        const a = p[i + 3] / 255, t = Math.min(1, Math.max(0, (a - 0.28) / 0.44));
        p[i + 3] = Math.round(t * t * (3 - 2 * t) * 255);
        // snap colour to the nearest of the two inks (smoothing blends them at edges)
        let best = 0, bd = 1e9;
        rgb.forEach((k, ki) => { const dd = (p[i] - k[0]) ** 2 + (p[i + 1] - k[1]) ** 2 + (p[i + 2] - k[2]) ** 2; if (dd < bd) { bd = dd; best = ki; } });
        if (p[i + 3] > 0) { p[i] = rgb[best][0]; p[i + 1] = rgb[best][1]; p[i + 2] = rgb[best][2]; }
      }
      g.putImageData(d, 0, 0);
      return c.toDataURL("image/png");
    }, { uri: "data:image/png;base64," + L.buf.toString("base64"), w: L.w, h: L.h, S: SCALE, rgb: colors });
    fs.writeFileSync(path.join(out, `securehub-${kind}-${name}.png`), Buffer.from(png.split(",")[1], "base64"));
  }
}
await browser.close();
