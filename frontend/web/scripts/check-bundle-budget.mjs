// Fails the build when what users download grows past the agreed budgets.
// Run after `npm run build`: `npm run budget`.
// Set BUDGET_REPORT=<file> to also write a Markdown evidence report (CI posts
// it on the pull request); it rechecks each gzip size with the gzip CLI.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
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
  // Amplify for Cognito sign-in (PR #13). Not a page: only Cognito builds load it,
  // on the sign-in screen; baseline 38.6 KB at 2026-10-15.
  cognitoAuth: 40 * KB,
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
const lines = [];
const rows = [];
const log = (line) => {
  console.log(line);
  lines.push(line);
};
const report = (label, size, limit, files = []) => {
  const ok = size <= limit;
  log(
    `${ok ? "ok  " : "FAIL"} ${label}: ${(size / KB).toFixed(1)} KB (budget ${(limit / KB).toFixed(0)} KB)`,
  );
  if (!ok) failures.push(label);
  rows.push({ label, size, limit, ok, files });
};

if (!initial.length) failures.push("no entry script found in dist/index.html");
report(
  `initial JS [${initial.join(", ")}]`,
  initial.reduce((sum, file) => sum + gzip(file), 0),
  BUDGET.initialJs,
  initial,
);
const css = assets.filter((f) => f.endsWith(".css"));
report(
  "CSS",
  css.reduce((sum, file) => sum + gzip(file), 0),
  BUDGET.css,
  css,
);
const isCognitoAuth = (f) => /^assets\/cognitoAuthentication-/.test(f);
const lazy = assets
  .filter((f) => f.endsWith(".js") && !initial.includes(f) && !isCognitoAuth(f))
  .map((file) => [file, gzip(file)])
  .sort((a, b) => b[1] - a[1]);
if (lazy.length)
  report(`largest page chunk [${lazy[0][0]}]`, lazy[0][1], BUDGET.pageChunk, [
    lazy[0][0],
  ]);
for (const file of assets.filter(isCognitoAuth))
  report(`Cognito auth chunk [${file}]`, gzip(file), BUDGET.cognitoAuth, [
    file,
  ]);
const images = assets
  .filter((f) => /\.(webp|avif|png|jpe?g|gif|svg)$/.test(f))
  .map((file) => [file, statSync(join(DIST, file)).size]);
for (const [file, size] of images)
  if (size > BUDGET.image) report(`image ${file}`, size, BUDGET.image);
const legacy = assets.filter((f) => /\.(png|jpe?g|gif)$/.test(f));
if (legacy.length) {
  log(
    `FAIL legacy image formats in the bundle (use WebP or SVG): ${legacy.join(", ")}`,
  );
  failures.push("legacy image formats");
}
const verdict = failures.length
  ? `Bundle budget exceeded: ${failures.join("; ")}`
  : "Bundle within budget.";
if (process.env.BUDGET_REPORT)
  writeFileSync(process.env.BUDGET_REPORT, evidence());
if (failures.length) {
  console.error(`\n${verdict}`);
  process.exit(1);
}
console.log(`\n${verdict}`);

// Markdown evidence: script output, then every gzip size recomputed with the
// gzip CLI (level 6, no file name, the same as zlib's default) next to the
// script's own bytes, the KB arithmetic, and the inputs the checks rely on.
function evidence() {
  const kb = (bytes) => (bytes / KB).toFixed(2);
  const cli = (file) =>
    execFileSync("gzip", ["-6", "-n", "-c", join(DIST, file)]).length;
  const meets = (ok) => (ok ? "✅ Meets" : "❌ Does not meet");
  const table = rows.flatMap(({ label, size, limit, ok, files }) =>
    files.length
      ? files.map((file, i) => {
          const node = gzip(file);
          const check = cli(file);
          return `| ${i ? "" : label.replace(/ \[.*/, "")} | \`${file}\` | ${node} | ${check} | ${node === check ? "✅" : "❌"} | ${i ? "" : `${size} ÷ 1024 = ${kb(size)} KB`} | ${i ? "" : `≤ ${(limit / KB).toFixed(0)} KB ${meets(ok)}`} |`;
        })
      : [
          `| ${label} | raw bytes | ${size} | – | – | ${size} ÷ 1024 = ${kb(size)} KB | ≤ ${(limit / KB).toFixed(0)} KB ${meets(ok)} |`,
        ],
  );
  const name = (file) => `\`${file.replace("assets/", "")}\``;
  const sized = (bytes, limit, what) =>
    `| ${what} | ${bytes} | ${kb(bytes)} KB | ≤ ${limit / KB} KB | ${meets(bytes <= limit)} |`;
  const inputs = [
    `| Initial JS files found in \`dist/index.html\` | ${initial.length ? initial.map(name).join(", ") : "none"} | – | – | ≥ 1 entry script | ${meets(initial.length > 0)} |`,
    ...lazy
      .slice(0, 4)
      .map(([file, size]) =>
        sized(size, BUDGET.pageChunk, `Page chunk (gzip) | ${name(file)}`),
      ),
    ...images.map(([file, size]) =>
      sized(size, BUDGET.image, `Image (raw) | ${name(file)}`),
    ),
    `| Legacy PNG/JPEG/GIF in \`dist/assets\` | ${legacy.length ? legacy.map(name).join(", ") : "none"} | – | – | none allowed | ${meets(!legacy.length)} |`,
  ];
  return [
    "<!-- securehub-bundle-budget -->",
    `## ${failures.length ? "❌" : "✅"} Bundle budget`,
    "",
    "```text",
    ...lines,
    "",
    verdict,
    "```",
    "",
    "### Evidence (gzip bytes, 1 KB = 1024 bytes)",
    "",
    "| Check | File | Node zlib | gzip CLI | Same | Total | Budget |",
    "| --- | --- | ---: | ---: | :---: | --- | --- |",
    ...table,
    "",
    "### Inputs and per-file limits",
    "",
    "| Check | File | Bytes | Size | Limit | Result |",
    "| --- | --- | ---: | ---: | --- | --- |",
    ...inputs,
    "",
    'Initial JS is what `dist/index.html` loads up front (`<script src>` and `<link rel="modulepreload">`). Page chunks show the four largest lazily loaded pages.',
    "",
  ].join("\n");
}
