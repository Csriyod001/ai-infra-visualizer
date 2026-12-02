import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const INDEX_CSS_PATH = path.resolve(import.meta.dirname, "../index.css");

describe("Tailwind v4 source guard & WCAG AA Light Mode tokens", () => {
  it('restricts @import "tailwindcss" to source("./") so docs/ and .agents/ markdown examples are excluded', () => {
    const css = fs.readFileSync(INDEX_CSS_PATH, "utf8");
    const firstLine = css.split(/\r?\n/)[0]?.trim();
    expect(firstLine).toBe('@import "tailwindcss" source("./");');
  });

  it("uses darkened Light Mode :root tokens for --primary, --tone-amber, and --tone-cyan (>= 4.5:1 AA)", () => {
    const css = fs.readFileSync(INDEX_CSS_PATH, "utf8");
    const rootBlock = css.split("\n.dark {")[0] ?? "";
    expect(rootBlock).toContain("--primary: oklch(0.455 0.145 232);");
    expect(rootBlock).toContain("--ring: oklch(0.455 0.145 232);");
    expect(rootBlock).toContain("--tone-cyan: oklch(0.445 0.14 232);");
    expect(rootBlock).toContain("--tone-amber: oklch(0.455 0.14 68);");
  });
});
