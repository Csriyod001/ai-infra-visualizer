import { describe, expect, it } from "vitest";
import { CHAPTER_REGISTRY } from "./ssot";
import { extractHeadings, searchChapters } from "./markdown";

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

  it("extracts clean H2/H3 headings across all 7 SSOT chapters", () => {
    for (const ch of CHAPTER_REGISTRY) {
      const headings = extractHeadings(ch.content);
      expect(headings.length).toBeGreaterThan(3);
      const uniqueIds = new Set(headings.map((h) => h.id));
      expect(uniqueIds.size).toBe(headings.length);
    }
  });

  it("searches across chapters for PagedAttention and SiamShield", () => {
    const paged = searchChapters(CHAPTER_REGISTRY, "PagedAttention");
    expect(paged.some((r) => r.chapterId === "m3")).toBe(true);

    const siam = searchChapters(CHAPTER_REGISTRY, "SiamShield");
    expect(siam.some((r) => r.chapterId === "m6")).toBe(true);
  });
});
