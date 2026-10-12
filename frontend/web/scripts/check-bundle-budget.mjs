// Fails the build when what users download grows past the agreed budgets.
// Run after `npm run build`: `npm run budget`.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const DIST = "dist";
const KB = 1024;
// Budgets (gzip). Baselines at 2026-10-13: initial JS 76.8 KB, CSS 9.5 KB,
// largest page chunk 17.1 KB (workspace), login photo 43 KB.
const BUDGET = {
  initialJs: 80 * KB, // entry + modulepreloaded vendor chunk: what every visit downloads
  css: 12 * KB,
  pageChunk: 25 * KB, // any single lazily loaded page
  image: 50 * KB, // any single image file (raw)
};

const gzip = (file) => gzipSync(readFileSync(join(DIST, file))).length;
const html = readFileSync(join(DIST, "index.html"), "utf8");
const initial = [
  ...html.matchAll(
    /<(?:script[^>]+src|link[^>]+rel="modulepreload"[^>]+href)="\/([^"]+\.js)"/g,
  ),
].map((match) => match[1]);
const assets = readdirSync(join(DIST, "assets")).map(
  (name) => `assets/${name}`,
);
const failures = [];
const report = (label, size, limit) => {
  const ok = size <= limit;
  console.log(
    `${ok ? "ok  " : "FAIL"} ${label}: ${(size / KB).toFixed(1)} KB (budget ${(limit / KB).toFixed(0)} KB)`,
  );
  if (!ok) failures.push(label);
};

if (!initial.length) failures.push("no entry script found in dist/index.html");
report(
  `initial JS [${initial.join(", ")}]`,
  initial.reduce((sum, file) => sum + gzip(file), 0),
  BUDGET.initialJs,
);
report(
  "CSS",
  assets
    .filter((f) => f.endsWith(".css"))
    .reduce((sum, file) => sum + gzip(file), 0),
  BUDGET.css,
);
const lazy = assets
  .filter((f) => f.endsWith(".js") && !initial.includes(f))
  .map((file) => [file, gzip(file)])
  .sort((a, b) => b[1] - a[1]);
if (lazy.length)
  report(`largest page chunk [${lazy[0][0]}]`, lazy[0][1], BUDGET.pageChunk);
for (const file of assets.filter((f) =>
  /\.(webp|avif|png|jpe?g|gif|svg)$/.test(f),
)) {
  const size = statSync(join(DIST, file)).size;
  if (size > BUDGET.image) report(`image ${file}`, size, BUDGET.image);
}
const legacy = assets.filter((f) => /\.(png|jpe?g|gif)$/.test(f));
if (legacy.length) {
  console.log(
    `FAIL legacy image formats in the bundle (use WebP or SVG): ${legacy.join(", ")}`,
  );
  failures.push("legacy image formats");
}
if (failures.length) {
  console.error(`\nBundle budget exceeded: ${failures.join("; ")}`);
  process.exit(1);
}
console.log("\nBundle within budget.");
