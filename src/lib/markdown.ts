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

function findTightestTermSpan(lower: string, terms: string[]): { start: number; end: number } | null {
  const occurrences: { pos: number; end: number; termIdx: number }[] = [];
  for (let t = 0; t < terms.length; t++) {
    const term = terms[t];
    let idx = lower.indexOf(term);
    if (idx === -1) return null;
    while (idx !== -1) {
      occurrences.push({ pos: idx, end: idx + term.length, termIdx: t });
      idx = lower.indexOf(term, idx + 1);
    }
  }
  occurrences.sort((a, b) => a.pos - b.pos);

  const counts = new Array<number>(terms.length).fill(0);
  let covered = 0;
  let left = 0;
  let bestStart = 0;
  let bestEnd = Number.POSITIVE_INFINITY;

  for (let right = 0; right < occurrences.length; right++) {
    const r = occurrences[right];
    if (counts[r.termIdx] === 0) covered++;
    counts[r.termIdx]++;

    while (covered === terms.length) {
      const l = occurrences[left];
      const spanStart = l.pos;
      let spanEnd = r.end;
      for (let k = left; k < right; k++) {
        if (occurrences[k].end > spanEnd) spanEnd = occurrences[k].end;
      }
      if (spanEnd - spanStart < bestEnd - bestStart) {
        bestStart = spanStart;
        bestEnd = spanEnd;
      }
      counts[l.termIdx]--;
      if (counts[l.termIdx] === 0) covered--;
      left++;
    }
  }

  return Number.isFinite(bestEnd) ? { start: bestStart, end: bestEnd } : null;
}

export function searchChapters(
  chapters: ChapterEntry[],
  query: string,
  limit = 25,
): SearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q || limit <= 0) return [];

  const rawTerms = q.split(/\s+/).filter(Boolean);
  const terms = Array.from(new Set(rawTerms));
  const isMultiTerm = terms.length > 1;
  const normalizedQuery = isMultiTerm ? rawTerms.join(" ") : terms[0];

  const exactMatches: SearchResult[] = [];
  const tokenMatches: SearchResult[] = [];

  for (const ch of chapters) {
    const lines = ch.content.split(/\r?\n/);
    const slugs = new SlugRegistry();
    let currentHeadingId: string | null = null;
    let currentHeadingText = ch.shortTitle;
    let fenceChar: string | null = null;
    let fenceLen = 0;
    let exactInChapter = 0;
    let tokenInChapter = 0;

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

      if (exactInChapter >= 5) {
        break;
      }

      const lower = line.toLowerCase();
      const exactIdx = lower.indexOf(normalizedQuery);
      if (exactIdx !== -1) {
        const start = Math.max(0, exactIdx - 36);
        const end = Math.min(line.length, exactIdx + normalizedQuery.length + 72);
        const snippet =
          (start > 0 ? "…" : "") +
          line.slice(start, end).trim() +
          (end < line.length ? "…" : "");

        exactMatches.push({
          chapterId: ch.id,
          chapterCode: ch.code,
          chapterTitle: ch.shortTitle,
          headingId: currentHeadingId,
          headingText: currentHeadingText,
          snippet,
        });
        exactInChapter++;
        if (!isMultiTerm && exactMatches.length >= limit) {
          return exactMatches;
        }
        continue;
      }

      if (isMultiTerm && tokenInChapter < 5) {
        const span = findTightestTermSpan(lower, terms);
        if (span) {
          const start = Math.max(0, span.start - 36);
          const end = Math.min(
            line.length,
            Math.max(span.start + 108, Math.min(span.end + 36, span.start + 180)),
          );
          const snippet =
            (start > 0 ? "…" : "") +
            line.slice(start, end).trim() +
            (end < line.length ? "…" : "");

          tokenMatches.push({
            chapterId: ch.id,
            chapterCode: ch.code,
            chapterTitle: ch.shortTitle,
            headingId: currentHeadingId,
            headingText: currentHeadingText,
            snippet,
          });
          tokenInChapter++;
        }
      }
    }
  }

  if (!isMultiTerm) {
    return exactMatches.slice(0, limit);
  }

  const perChapterCount = new Map<string, number>();
  const combined: SearchResult[] = [];
  for (const r of [...exactMatches, ...tokenMatches]) {
    const count = perChapterCount.get(r.chapterId) ?? 0;
    if (count >= 5) continue;
    perChapterCount.set(r.chapterId, count + 1);
    combined.push(r);
    if (combined.length >= limit) break;
  }
  return combined;
}

const TEXT_CMDS = ["\\text{", "\\textbf{", "\\textit{", "\\textrm{"];

function escapeAmpersandInTextCmd(mathBody: string): string {
  let out = "";
  let i = 0;
  while (i < mathBody.length) {
    const matchedCmd = TEXT_CMDS.find((cmd) => mathBody.startsWith(cmd, i));
    if (matchedCmd) {
      out += matchedCmd;
      i += matchedCmd.length;
      let depth = 1;
      while (i < mathBody.length && depth > 0) {
        const ch = mathBody[i];
        if (ch === "\\" && i + 1 < mathBody.length) {
          out += ch + mathBody[i + 1];
          i += 2;
          continue;
        }
        if (ch === "{") depth++;
        else if (ch === "}") depth--;
        if (ch === "&" && depth > 0) {
          out += "\\&";
        } else {
          out += ch;
        }
        i++;
      }
    } else {
      out += mathBody[i];
      i++;
    }
  }
  return out;
}

function normalizeMathBody(body: string): string {
  // Replace only unescaped `\$` (odd count of preceding backslashes) so LaTeX `\\$` newlines stay intact
  const withDollar = body.replace(/(\\+)\$/g, (match, slashes: string) =>
    slashes.length % 2 === 1 ? `${slashes.slice(0, -1)}\\char36 ` : match,
  );
  return escapeAmpersandInTextCmd(withDollar);
}

function preprocessInlineLine(line: string): string {
  let out = "";
  let i = 0;
  const n = line.length;

  while (i < n) {
    // Skip inline code spans (`...`)
    if (line[i] === "`") {
      let tickLen = 1;
      while (i + tickLen < n && line[i + tickLen] === "`") tickLen++;
      const delim = "`".repeat(tickLen);
      const end = line.indexOf(delim, i + tickLen);
      if (end !== -1) {
        out += line.slice(i, end + tickLen);
        i = end + tickLen;
        continue;
      }
      out += delim;
      i += tickLen;
      continue;
    }

    // Preserve escaped characters outside math (e.g., \$10 in prose)
    if (line[i] === "\\" && i + 1 < n) {
      out += line[i] + line[i + 1];
      i += 2;
      continue;
    }

    // Single-line display math $$...$$
    if (line[i] === "$" && line[i + 1] === "$") {
      let j = i + 2;
      let found = -1;
      while (j < n - 1) {
        if (line[j] === "\\" && j + 1 < n) {
          j += 2;
          continue;
        }
        if (line[j] === "$" && line[j + 1] === "$") {
          found = j;
          break;
        }
        j++;
      }
      if (found !== -1) {
        out += `$$${normalizeMathBody(line.slice(i + 2, found))}$$`;
        i = found + 2;
        continue;
      }
      out += "$$";
      i += 2;
      continue;
    }

    // Inline math $...$ (skip \$ inside math so remark-math does not split on escaped currency)
    if (line[i] === "$" && i + 1 < n && line[i + 1] !== " " && line[i + 1] !== "\t" && line[i + 1] !== "$") {
      let j = i + 1;
      let found = -1;
      while (j < n) {
        if (line[j] === "\\" && j + 1 < n) {
          j += 2;
          continue;
        }
        if (line[j] === "$" && line[j - 1] !== " " && line[j - 1] !== "\t") {
          found = j;
          break;
        }
        j++;
      }
      if (found !== -1) {
        out += `$${normalizeMathBody(line.slice(i + 1, found))}$`;
        i = found + 1;
        continue;
      }
    }

    out += line[i];
    i++;
  }

  return out;
}

/**
 * Normalizes KaTeX-incompatible patterns from the read-only SSOT handbook markdown
 * (e.g. `\$` inside `$...$` math and unescaped `&` inside `\text{...}`) without
 * modifying fenced code blocks, inline code spans, or prose currency escapes.
 */
export function preprocessHandbookMath(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const result: string[] = [];

  let fenceChar: string | null = null;
  let fenceLen = 0;
  let inDisplayMath = false;

  for (const line of lines) {
    if (fenceChar === null) {
      const open = FENCE_OPEN_RE.exec(line);
      if (open && !(open[1][0] === "`" && open[2].includes("`"))) {
        fenceChar = open[1][0];
        fenceLen = open[1].length;
        result.push(line);
        continue;
      }

      const trimmed = line.trim();
      if (trimmed === "$$") {
        inDisplayMath = !inDisplayMath;
        result.push(line);
        continue;
      }

      if (
        !inDisplayMath &&
        trimmed.startsWith("$$") &&
        trimmed.endsWith("$$") &&
        trimmed.length > 4 &&
        trimmed.indexOf("$$", 2) === trimmed.length - 2
      ) {
        const indent = line.slice(0, line.length - line.trimStart().length);
        const inner = trimmed.slice(2, -2).trim();
        result.push(`${indent}$$`, `${indent}${normalizeMathBody(inner)}`, `${indent}$$`);
        continue;
      }

      if (inDisplayMath) {
        result.push(normalizeMathBody(line));
      } else {
        result.push(preprocessInlineLine(line));
      }
    } else {
      const trimmed = line.trim();
      if (trimmed.length >= fenceLen && [...trimmed].every((c) => c === fenceChar)) {
        fenceChar = null;
        fenceLen = 0;
      }
      result.push(line);
    }
  }

  return result.join("\n");
}
