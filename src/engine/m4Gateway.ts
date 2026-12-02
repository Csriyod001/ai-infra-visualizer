const ZERO_WIDTH_RE = /[\u200b\u200c\u200d\ufeff]/g;
const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const DASH_RE = /[–—−]/g;

/**
 * Normalizes text identically to `PDPAPIIMasker.normalize_text` in `pdpa_guardrail.py`:
 * NFKC -> strip zero-width chars -> fold Thai numerals (๐-๙ -> 0-9) -> unify dashes.
 */
export function normalizePdpaText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(ZERO_WIDTH_RE, "")
    .replace(/[๐-๙]/g, (ch) => String(THAI_DIGITS.indexOf(ch)))
    .replace(DASH_RE, "-");
}

// Digit boundaries (?<!\d)...(?!\d) catch Thai contiguous scripts like "เลขบัตร1100701234561ครับ"
const THAI_ID_RE = /(?<!\d)[1-8](?:[-\s]?\d{4}[-\s]?\d{5}[-\s]?\d{2}[-\s]?\d|\d{12})(?!\d)/g;
const THAI_PHONE_RE = /(?<![\d.])(?:0|\+?66[-\s]?)[689]\d[-\s]?\d{3}[-\s]?\d{4}(?!\d)/g;

export function validateThaiIdChecksum(input: string): boolean {
  const clean = normalizePdpaText(input).replace(/\D/g, "");
  if (clean.length !== 13 || clean[0] === "0" || clean[0] === "9") return false;
  let total = 0;
  for (let i = 0; i < 12; i++) {
    total += Number(clean[i]) * (13 - i);
  }
  const checkDigit = (11 - (total % 11)) % 10;
  return checkDigit === Number(clean[12]);
}

export function maskThaiPii(
  text: string,
  strictChecksum = false,
): { masked: string; redactions: number; normalized: string } {
  const normalized = normalizePdpaText(text);
  let redactions = 0;
  const maskedIds = normalized.replace(THAI_ID_RE, (candidate) => {
    if (strictChecksum && !validateThaiIdChecksum(candidate)) return candidate;
    redactions += 1;
    return "<THAI_ID_REDACTED>";
  });
  const masked = maskedIds.replace(THAI_PHONE_RE, () => {
    redactions += 1;
    return "<THAI_PHONE_REDACTED>";
  });
  return { masked, redactions, normalized };
}

export function maskPostCallOutput(responseText: string, strictChecksum = false) {
  const { masked, redactions } = maskThaiPii(responseText, strictChecksum);
  return {
    masked,
    outputRedactions: redactions,
    hook: "async_post_call_success_hook" as const,
    defenseLayers: [
      "Layer-1 Regex (pre_call + post_call)",
      "Layer-2 NER (Presidio / WangchanBERTa)",
      "Layer-3 Sliding-Window SSE Buffer (24-char lookbehind) + Audit",
    ] as const,
  };
}

export interface EppBackendState {
  id: string;
  prefixHitRatio: number;
  waitingQueue: number;
  kvCacheUsage: number;
}

export function extractThaiIdCandidates(text: string): string[] {
  return normalizePdpaText(text).match(THAI_ID_RE) ?? [];
}

export function scoreEppBackend(
  b: Omit<EppBackendState, "id">,
  qMax = 32,
  wPrefix = 2.0,
  wQueue = 3.0,
  wKv = 2.5,
): number {
  const safeQMax = Number.isFinite(qMax) && qMax > 0 ? qMax : 32;
  const safeHit = Number.isFinite(b.prefixHitRatio) ? Math.min(1, Math.max(0, b.prefixHitRatio)) : 0;
  const safeQueue = Number.isFinite(b.waitingQueue) ? Math.max(0, b.waitingQueue) : 0;
  const safeKv = Number.isFinite(b.kvCacheUsage) ? Math.min(1, Math.max(0, b.kvCacheUsage)) : 0;
  const score = wPrefix * safeHit - wQueue * (safeQueue / safeQMax) - wKv * safeKv;
  return Math.round(score * 1000) / 1000;
}

export function pickEppEndpoint(
  backends: EppBackendState[],
  criticality: "Critical" | "Sheddable",
  sheddableKvThreshold = 0.85,
): {
  shed429: boolean;
  winnerId: string | null;
  scores: Record<string, number>;
} {
  const scores: Record<string, number> = {};
  for (const b of backends) {
    scores[b.id] = scoreEppBackend(b);
  }
  const candidates =
    criticality === "Sheddable"
      ? backends.filter((b) => b.kvCacheUsage < sheddableKvThreshold)
      : backends;

  if (candidates.length === 0) {
    return { shed429: true, winnerId: null, scores };
  }

  let best = candidates[0];
  for (const c of candidates) {
    if (scores[c.id] > scores[best.id]) best = c;
  }
  return { shed429: false, winnerId: best.id, scores };
}

export function simulateFailover(input: {
  primaryLatencyMs: number;
  primaryHttp503: boolean;
  streamTimeoutMs?: number;
}) {
  const timeout =
    Number.isFinite(input.streamTimeoutMs) && (input.streamTimeoutMs ?? 0) > 0
      ? (input.streamTimeoutMs as number)
      : 3000;
  const latency = Number.isFinite(input.primaryLatencyMs) ? Math.max(0, input.primaryLatencyMs) : 0;
  const fallbackTriggered = input.primaryHttp503 || latency > timeout;
  return {
    fallbackTriggered,
    routedBackend: fallbackTriggered ? "vllm-secondary-svc" : "vllm-primary-svc",
    effectiveLatencyMs: input.primaryHttp503 ? timeout : Math.min(latency, timeout),
  };
}
