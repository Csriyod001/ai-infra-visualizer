import { describe, expect, it } from "vitest";
import katex from "katex";
import { CHAPTER_REGISTRY } from "./ssot";
import { extractHeadings, preprocessHandbookMath, searchChapters, slugifyHeading } from "./markdown";

describe("markdown indexer (fence-aware ToC & search)", () => {
  it("ignores headings and comments inside fenced code blocks", () => {
    const md = [
      "## 1. Real Section",
      "```bash",
      "# bash comment",
      "## fake heading in bash",
      "```",
      "~~~markdown",
      "### fake heading in tilde fence",
      "~~~",
      "### 1.1 Real Sub-section",
    ].join("\n");

    const headings = extractHeadings(md);
    expect(headings.map((h) => h.text)).toEqual(["1. Real Section", "1.1 Real Sub-section"]);
  });

  it("extracts clean H2/H3 headings across all 8 SSOT chapters", () => {
    expect(CHAPTER_REGISTRY).toHaveLength(8);
    expect(CHAPTER_REGISTRY.some((c) => c.id === "m7")).toBe(true);
    for (const ch of CHAPTER_REGISTRY) {
      const headings = extractHeadings(ch.content);
      expect(headings.length).toBeGreaterThan(3);
      const uniqueIds = new Set(headings.map((h) => h.id));
      expect(uniqueIds.size).toBe(headings.length);
    }
  });

  it("searches across chapters for PagedAttention, SiamShield, and M7 Kueue/DRA/Slurm", () => {
    const paged = searchChapters(CHAPTER_REGISTRY, "PagedAttention");
    expect(paged.some((r) => r.chapterId === "m3")).toBe(true);

    const siam = searchChapters(CHAPTER_REGISTRY, "SiamShield");
    expect(siam.some((r) => r.chapterId === "m6")).toBe(true);

    expect(searchChapters(CHAPTER_REGISTRY, "Kueue").some((r) => r.chapterId === "m7")).toBe(true);
    expect(searchChapters(CHAPTER_REGISTRY, "ResourceClaimTemplate").some((r) => r.chapterId === "m7")).toBe(true);
    expect(searchChapters(CHAPTER_REGISTRY, "Slurm").some((r) => r.chapterId === "m7")).toBe(true);
  });

  it("returns empty results for blank or unmatched search queries", () => {
    expect(searchChapters(CHAPTER_REGISTRY, "")).toEqual([]);
    expect(searchChapters(CHAPTER_REGISTRY, "   ")).toEqual([]);
    expect(searchChapters(CHAPTER_REGISTRY, "no_such_token_xyz_999")).toEqual([]);
    expect(searchChapters(CHAPTER_REGISTRY, "KEDA", 0)).toEqual([]);
  });

  it("supports multi-term token matching across chapters (regression DEF-26: 'KEDA Dual' matches both M5 and M6)", () => {
    const kedaDual = searchChapters(CHAPTER_REGISTRY, "KEDA Dual");
    expect(kedaDual.some((r) => r.chapterId === "m5")).toBe(true);
    expect(kedaDual.some((r) => r.chapterId === "m6")).toBe(true);
    // Exact phrase match ('KEDA Dual Triggers' in M6) ranks ahead of reordered token match ('Dual-Trigger KEDA' in M5)
    expect(kedaDual[0].chapterId).toBe("m6");
    const m5Hit = kedaDual.find((r) => r.chapterId === "m5");
    expect(m5Hit?.snippet.toLowerCase()).toContain("dual-trigger keda");

    // Handles extra whitespace, reversed order, and duplicated single-term queries
    const reversed = searchChapters(CHAPTER_REGISTRY, "  Dual   KEDA  ");
    expect(reversed.some((r) => r.chapterId === "m5")).toBe(true);
    expect(reversed.some((r) => r.chapterId === "m6")).toBe(true);

    const repeatedSingle = searchChapters(CHAPTER_REGISTRY, "KEDA KEDA");
    expect(repeatedSingle.length).toBeGreaterThan(0);
    expect(repeatedSingle.some((r) => r.chapterId === "m5")).toBe(true);

    // Mixed Thai + English multi-term query
    const pdpaThai = searchChapters(CHAPTER_REGISTRY, "PDPA 13");
    expect(pdpaThai.some((r) => r.chapterId === "m4" || r.chapterId === "m6")).toBe(true);

    // Long line where term 1 appears far before a tight pair of (term 1 + term 2):
    // snippet must center on the tightest span so BOTH terms remain visible.
    const syntheticChapters = [
      {
        ...CHAPTER_REGISTRY[0],
        id: "syn",
        code: "SYN",
        content: `## Heading\nIntro mentions keda ${"x".repeat(240)} then explains Dual-Trigger KEDA scaling cleanly.`,
      },
    ];
    const tightHit = searchChapters(syntheticChapters, "KEDA Dual");
    expect(tightHit).toHaveLength(1);
    expect(tightHit[0].snippet.toLowerCase()).toContain("dual-trigger keda");

    // Requires all terms to match on the line
    expect(searchChapters(CHAPTER_REGISTRY, "KEDA nonexistent_token_xyz")).toEqual([]);
  });

  it("preprocessHandbookMath fixes escaped dollars & ampersands in math without mutating code blocks", () => {
    const sample = [
      "Prose budget \\$10 stays untouched.",
      "Inline math: $\\$5.62 / 1\\text{M}$ and $P_{\\text{API}} = \\$0.60 / 1\\text{M}$",
      "Display: $$\\underbrace{x}_{\\text{Decompression & OverlayFS Write}}$$",
      "```bash",
      "echo '$\\$5.62' # code block stays untouched",
      "```",
    ].join("\n");

    const normalized = preprocessHandbookMath(sample);
    expect(normalized).toContain("Prose budget \\$10 stays untouched.");
    expect(normalized).toContain("$\\char36 5.62 / 1\\text{M}$");
    expect(normalized).toContain("$P_{\\text{API}} = \\char36 0.60 / 1\\text{M}$");
    expect(normalized).toContain("\\text{Decompression \\& OverlayFS Write}");
    expect(normalized).toContain("echo '$\\$5.62' # code block stays untouched");

    // Verify zero KaTeX parse errors across ALL 8 SSOT chapters after preprocessing
    for (const ch of CHAPTER_REGISTRY) {
      const clean = preprocessHandbookMath(ch.content);
      const lines = clean.split(/\r?\n/);
      let fence: string | null = null;
      let fenceLen = 0;
      const nonCodeLines: string[] = [];
      for (const line of lines) {
        if (!fence) {
          const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
          if (m && !(m[1][0] === "`" && m[2].includes("`"))) {
            fence = m[1][0];
            fenceLen = m[1].length;
            continue;
          }
          nonCodeLines.push(line.replace(/`[^`]*`/g, ""));
        } else {
          const t = line.trim();
          if (t.length >= fenceLen && [...t].every((c) => c === fence)) {
            fence = null;
            fenceLen = 0;
          }
        }
      }
      const text = nonCodeLines.join("\n");
      const displayRe = /\$\$([\s\S]+?)\$\$/g;
      for (const m of text.matchAll(displayRe)) {
        expect(() => katex.renderToString(m[1], { displayMode: true, strict: false, throwOnError: true })).not.toThrow();
      }
      const withoutDisplay = text.replace(displayRe, "");
      const inlineRe = /(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g;
      for (const m of withoutDisplay.matchAll(inlineRe)) {
        expect(() => katex.renderToString(m[1], { displayMode: false, strict: false, throwOnError: true })).not.toThrow();
      }
    }
  });

  it("preprocessHandbookMath preserves LaTeX \\\\$ newlines and escapes & inside \\textbf/\\textrm", () => {
    const edge = [
      "$$",
      "a &= 1 \\\\$2 &= b",
      "\\textbf{Cost & Latency} + \\textrm{Prefill & Decode}",
      "$$",
      "Unclosed $50 currency stays intact.",
    ].join("\n");
    const out = preprocessHandbookMath(edge);
    expect(out).toContain("a &= 1 \\\\$2 &= b");
    expect(out).toContain("\\textbf{Cost \\& Latency}");
    expect(out).toContain("\\textrm{Prefill \\& Decode}");
    expect(out).toContain("Unclosed $50 currency stays intact.");
  });

  it("resolves every in-document #anchor link across M0-M7 via exact ID or slugifyHeading fallback and has 0 literal <br> in M7", () => {
    const anchorRe = /\]\(#([^)]+)\)/g;
    for (const ch of CHAPTER_REGISTRY) {
      const headingIds = new Set(extractHeadings(ch.content).map((h) => h.id));
      for (const match of ch.content.matchAll(anchorRe)) {
        let rawId = match[1];
        try {
          rawId = decodeURIComponent(rawId);
        } catch {
          // ignore
        }
        const resolved = headingIds.has(rawId) || headingIds.has(slugifyHeading(rawId));
        expect(resolved, `Broken anchor #${rawId} in ${ch.id}`).toBe(true);
      }
    }
    const ch7 = CHAPTER_REGISTRY.find((c) => c.id === "m7")!;
    expect(/<br\s*\/?>/i.test(ch7.content)).toBe(false);
  });
});
