// usage: node build.mjs <outDir> <playwright>  — writes SVGs + HD PNGs from the traced paths
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const [out, pw] = process.argv.slice(2);
const { chromium } = require(pw);
fs.mkdirSync(out, { recursive: true });
const variants = {
  light: ["#1f2d5c", "#2563eb"],
  original: ["#0a2c4e", "#06b2d2"],
};
const svg = (v, [navy, cyan]) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${v.W} ${v.H}" width="${v.W}" height="${v.H}">` +
  `<path fill="${navy}" fill-rule="evenodd" d="${v.navy}"/><path fill="${cyan}" fill-rule="evenodd" d="${v.cyan}"/></svg>`;
const sizes = { lockup: [["", 4000], ["-2000", 2000], ["-1000", 1000]], mark: [["", 2048], ["-1024", 1024], ["-512", 512], ["-256", 256], ["-128", 128], ["-64", 64]] };
// "Secure Hub" -> "SecureHub": slide every glyph right of the word space left so the gap
// before "H" matches the letter spacing inside "Secure". Coordinates are absolute x,y pairs.
function closeWordGap(v) {
  const subs = v.navy.split(/(?=M)/).map((d) => {
    const xs = d.match(/-?[\d.]+/g).map(Number).filter((_, i) => i % 2 === 0);
    return { d, min: Math.min(...xs), max: Math.max(...xs) };
  });
  const text = subs.filter((s) => s.min > v.H * 0.9).sort((a, b) => a.min - b.min); // glyphs sit right of the shield
  let gapAt = -1, gap = 0, reach = -Infinity;
  const gaps = [];
  for (const s of text) {
    if (reach > -Infinity && s.min > reach) { gaps.push(s.min - reach); if (s.min - reach > gap) { gap = s.min - reach; gapAt = s.min; } }
    reach = Math.max(reach, s.max);
  }
  const typical = gaps.filter((g) => g !== gap).sort((a, b) => a - b)[Math.floor((gaps.length - 1) / 2)];
  const shift = Math.round(gap - typical);
  const navy = subs.map((s) => s.min >= gapAt ? s.d.replace(/(-?[\d.]+)([ ,]+)(-?[\d.]+)/g, (_, x, sep, y) => `${+(x - shift).toFixed(3)}${sep}${y}`) : s.d).join("");
  console.log("word gap", gap.toFixed(1), "-> letter gap", typical.toFixed(1), "shift", shift);
  return { ...v, navy, W: v.W - shift };
}

const browser = await chromium.launch();
const page = await browser.newPage();
for (const kind of ["lockup", "mark"]) {
  let v = JSON.parse(fs.readFileSync(`vec-${kind}.json`));
  if (kind === "lockup") v = closeWordGap(v);
  for (const [name, cols] of Object.entries(variants)) {
    const s = svg(v, cols);
    fs.writeFileSync(path.join(out, `securehub-${kind}-${name}.svg`), s);
    for (const [suffix, px] of sizes[kind]) {
      // lockup sized by width, mark sized by height
      const w = kind === "lockup" ? px : Math.round(px * v.W / v.H), h = kind === "lockup" ? Math.round(px * v.H / v.W) : px;
      await page.setViewportSize({ width: w, height: h });
      await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${w}px;height:${h}px}</style>${s}`);
      await page.screenshot({ path: path.join(out, `securehub-${kind}-${name}${suffix}.png`), omitBackground: true });
    }
  }
}
await browser.close();
