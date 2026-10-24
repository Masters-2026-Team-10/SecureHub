import { expect, it } from "vitest";

// Arrows, geometric shapes and dingbats render differently per font (some as emoji)
// and are read aloud by screen readers. Use Lucide icons with aria-hidden instead.
const GLYPH_ICON = /[←-⇿■-◿☀-➿]/u;

const sources = import.meta.glob<string>("../../src/**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
});

it("uses icon components, not text characters, for icons", () => {
  const offenders = Object.entries(sources).flatMap(([file, code]) =>
    code
      .split("\n")
      .map((line, index) => ({ line, at: `${file}:${index + 1}` }))
      .filter(({ line }) => GLYPH_ICON.test(line))
      .map(({ at, line }) => `${at}  ${line.trim()}`),
  );
  expect(Object.keys(sources).length).toBeGreaterThan(20);
  expect(offenders).toEqual([]);
});
