// usage: node vectorize.mjs <upscaled-original.png> <out.svg-basename>
// Splits the two inks into masks and traces each into smooth Bezier paths.
import fs from "node:fs"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const UPNG = require("upng-js"); const { Potrace } = require("potrace");
const [inp, base] = process.argv.slice(2);
const im = UPNG.decode(fs.readFileSync(inp));
const p = new Uint8Array(UPNG.toRGBA8(im)[0]); const W = im.width, H = im.height;
const NAVY = [10, 44, 78], CYAN = [6, 178, 210];
const paths = {};
for (const [name, ink] of [["navy", NAVY], ["cyan", CYAN]]) {
  const m = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const d = (k) => (p[i*4]-k[0])**2 + (p[i*4+1]-k[1])**2 + (p[i*4+2]-k[2])**2;
    const mine = d(ink) <= d(ink === NAVY ? CYAN : NAVY);
    const v = mine ? 255 - p[i*4+3] : 255; // dark = ink coverage
    m[i*4] = m[i*4+1] = m[i*4+2] = v; m[i*4+3] = 255;
  }
  // soften source artefacts before tracing: two passes of a separable box blur on the coverage channel
  const R = 3, g = new Float32Array(W * H), t = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = m[i * 4];
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -R; k <= R; k++) { const xx = x + k; if (xx >= 0 && xx < W) { s += g[y * W + xx]; n++; } } t[y * W + x] = s / n; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -R; k <= R; k++) { const yy = y + k; if (yy >= 0 && yy < H) { s += t[yy * W + x]; n++; } } g[y * W + x] = s / n; }
  }
  for (let i = 0; i < W * H; i++) m[i * 4] = m[i * 4 + 1] = m[i * 4 + 2] = Math.round(g[i]);
  const file = `${base}-${name}-mask.png`;
  fs.writeFileSync(file, Buffer.from(UPNG.encode([m.buffer], W, H, 0)));
  const tracer = new Potrace({ threshold: 128, turdSize: 30, alphaMax: 1.0, optCurve: true, optTolerance: 0.6 });
  await new Promise((res, rej) => tracer.loadImage(file, (e) => (e ? rej(e) : res())));
  paths[name] = tracer.getPathTag().match(/ d="([^"]+)"/)[1];
}
fs.writeFileSync(`${base}.json`, JSON.stringify({ W, H, ...paths }));
console.log(base, W, H, paths.navy.length, paths.cyan.length);
