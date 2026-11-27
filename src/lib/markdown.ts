import type { ChapterEntry } from "./ssot";

export interface HeadingItem {
  id: string;
  level: 2 | 3;
  text: string;
}

export interface SearchResult {
  chapterId: string;
  chapterCode: string;
  chapterTitle: string;
  headingId: string | null;
  headingText: string;
  snippet: string;
}

const INLINE_MD_LINK_RE = /!?\[([^\]]*)\]\([^)]*\)/g;
const FENCE_OPEN_RE = /^\s*(`{3,}|~{3,})(.*)$/;
const HEADING_RE = /^(#{2,3})\s+(.+?)\s*$/;

export function cleanHeadingText(raw: string): string {
  return raw
    .replace(INLINE_MD_LINK_RE, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__|\*|_)/g, "")
    .replace(/\\\$/g, "$")
    .replace(/\s+#+\s*$/, "")
    .trim();
}

export function slugifyHeading(raw: string): string {
  const plain = cleanHeadingText(raw).toLowerCase();
  let out = "";
  for (const ch of plain) {
    if (ch === " " || ch === "-" || ch === "_") {
      out += ch === " " ? "-" : ch;
    } else if (/[\p{L}\p{M}\p{N}]/u.test(ch)) {
      out += ch;
    }
  }
  return out.replace(/-+/g, "-").replace(/^-|-$/g, "") || "section";
}

export class SlugRegistry {
  private counts = new Map<string, number>();

  next(rawTitle: string): string {
    const base = slugifyHeading(rawTitle);
    const n = this.counts.get(base) ?? 0;
    this.counts.set(base, n + 1);
    return n === 0 ? base : `${base}-${n}`;
  }
}

/**
 * Extract H2 and H3 headings while strictly ignoring CommonMark fenced code blocks
 * so bash `#` comments or embedded ADR examples never pollute the ToC.
 */
export function extractHeadings(markdown: string): HeadingItem[] {
  const lines = markdown.split(/\r?\n/);
  const slugs = new SlugRegistry();
  const headings: HeadingItem[] = [];

  let fenceChar: string | null = null;
  let fenceLen = 0;

  for (const line of lines) {
    if (fenceChar === null) {
      const open = FENCE_OPEN_RE.exec(line);
      if (open) {
        const marker = open[1];
        const info = open[2];
        if (!(marker[0] === "`" && info.includes("`"))) {
          fenceChar = marker[0];
          fenceLen = marker.length;
          continue;
        }
      }
      const m = HEADING_RE.exec(line);
      if (m) {
        const level = m[1].length as 2 | 3;
        const text = cleanHeadingText(m[2]);
        headings.push({ id: slugs.next(text), level, text });
      }
    } else {
      const trimmed = line.trim();
      if (trimmed.length >= fenceLen && [...trimmed].every((c) => c === fenceChar)) {
        fenceChar = null;
        fenceLen = 0;
      }
    }
  }
  return headings;
}

export function searchChapters(
  chapters: ChapterEntry[],
  query: string,
  limit = 25,
): SearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const results: SearchResult[] = [];
  for (const ch of chapters) {
    const lines = ch.content.split(/\r?\n/);
    const slugs = new SlugRegistry();
    let currentHeadingId: string | null = null;
    let currentHeadingText = ch.shortTitle;
    let fenceChar: string | null = null;
    let fenceLen = 0;
    let matchesInChapter = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (fenceChar === null) {
        const open = FENCE_OPEN_RE.exec(line);
        if (open && !(open[1][0] === "`" && open[2].includes("`"))) {
          fenceChar = open[1][0];
          fenceLen = open[1].length;
        } else {
          const hm = HEADING_RE.exec(line);
          if (hm) {
            currentHeadingText = cleanHeadingText(hm[2]);
            currentHeadingId = slugs.next(currentHeadingText);
          }
        }
      } else {
        const trimmed = line.trim();
        if (trimmed.length >= fenceLen && [...trimmed].every((c) => c === fenceChar)) {
          fenceChar = null;
          fenceLen = 0;
        }
      }

      const lower = line.toLowerCase();
      const idx = lower.indexOf(q);
      if (idx !== -1) {
        const start = Math.max(0, idx - 36);
        const end = Math.min(line.length, idx + q.length + 72);
        const snippet =
          (start > 0 ? "…" : "") +
          line.slice(start, end).trim() +
          (end < line.length ? "…" : "");

        results.push({
          chapterId: ch.id,
          chapterCode: ch.code,
          chapterTitle: ch.shortTitle,
          headingId: currentHeadingId,
          headingText: currentHeadingText,
          snippet,
        });
        matchesInChapter++;
        if (results.length >= limit) return results;
        if (matchesInChapter >= 5) break;
      }
    }
  }
  return results;
}
