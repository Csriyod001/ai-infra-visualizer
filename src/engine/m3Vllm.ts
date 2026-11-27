export interface KvPoolInput {
  vramGb: number;
  gpuUtil: number;
  weightsGb: number;
  overheadGb: number;
  kvBytesPerToken: number;
}

export function computeKvPool(input: KvPoolInput): { kvPoolGb: number; kvTokens: number } {
  const vramGb = Number.isFinite(input.vramGb) ? Math.max(0, input.vramGb) : 0;
  const gpuUtil = Number.isFinite(input.gpuUtil) ? Math.min(1, Math.max(0, input.gpuUtil)) : 0;
  const weightsGb = Number.isFinite(input.weightsGb) ? Math.max(0, input.weightsGb) : 0;
  const overheadGb = Number.isFinite(input.overheadGb) ? Math.max(0, input.overheadGb) : 0;
  const kvPoolGb = Math.max(0, vramGb * gpuUtil - weightsGb - overheadGb);
  const kvTokens =
    Number.isFinite(input.kvBytesPerToken) && input.kvBytesPerToken > 0
      ? Math.floor((kvPoolGb * 1024 ** 3) / input.kvBytesPerToken)
      : 0;
  return { kvPoolGb: Math.round(kvPoolGb * 100) / 100, kvTokens };
}

export interface UnitEconInput {
  gpuHourlyUsd: number;
  peakTps: number;
  utilizationPct: number;
  apiPricePer1M: number;
}

export function computeUnitEconomics(input: UnitEconInput): {
  costPer1M: number;
  breakEvenPct: number;
  savingsPct: number;
} {
  const gpuHourlyUsd = Number.isFinite(input.gpuHourlyUsd) ? Math.max(0, input.gpuHourlyUsd) : 0;
  const peakTps = Number.isFinite(input.peakTps) ? Math.max(1, input.peakTps) : 1;
  const utilPct = Number.isFinite(input.utilizationPct) ? Math.min(100, Math.max(1, input.utilizationPct)) : 1;
  const apiPrice = Number.isFinite(input.apiPricePer1M) ? Math.max(0.01, input.apiPricePer1M) : 0.01;

  const util = utilPct / 100;
  const denom = peakTps * 3600;
  const costPer1M = (gpuHourlyUsd * 1_000_000) / (denom * util);
  const breakEvenPct = ((gpuHourlyUsd * 1_000_000) / (denom * apiPrice)) * 100;
  const savingsPct = ((apiPrice - costPer1M) / apiPrice) * 100;
  return {
    costPer1M: Math.round(costPer1M * 100) / 100,
    breakEvenPct: Math.round(breakEvenPct * 10) / 10,
    savingsPct: Math.round(savingsPct * 10) / 10,
  };
}

export type BlockState = "shared" | "unique" | "free" | "preempted";

export interface PagedAttentionInput {
  totalBlocks: number;
  activeSeqs: number;
  sharedPrefixBlocks: number;
  uniqueBlocksPerSeq: number;
  enableApc: boolean;
}

export function simulatePagedAttention(input: PagedAttentionInput) {
  const totalBlocks = Number.isFinite(input.totalBlocks) ? Math.max(0, Math.trunc(input.totalBlocks)) : 0;
  const activeSeqs = Number.isFinite(input.activeSeqs) ? Math.max(0, Math.trunc(input.activeSeqs)) : 0;
  const sharedPrefixBlocks = Number.isFinite(input.sharedPrefixBlocks) ? Math.max(0, Math.trunc(input.sharedPrefixBlocks)) : 0;
  const uniqueBlocksPerSeq = Number.isFinite(input.uniqueBlocksPerSeq) ? Math.max(0, Math.trunc(input.uniqueBlocksPerSeq)) : 0;

  const sharedBlocksUsed =
    activeSeqs === 0
      ? 0
      : input.enableApc
        ? sharedPrefixBlocks
        : sharedPrefixBlocks * activeSeqs;
  const uniqueBlocksUsed = uniqueBlocksPerSeq * activeSeqs;
  const totalBlocksNeeded = sharedBlocksUsed + uniqueBlocksUsed;
  const overflow = Math.max(0, totalBlocksNeeded - totalBlocks);
  const usedBlocks = Math.min(totalBlocks, totalBlocksNeeded);
  const kvUsagePct = totalBlocks > 0 ? Math.min(100, Math.round((totalBlocksNeeded / totalBlocks) * 100)) : 0;
  const preemptions = overflow > 0 ? Math.ceil(overflow / Math.max(1, uniqueBlocksPerSeq)) : 0;

  // Only highlight blocks as "shared" when APC is actually enabled; duplicated prefixes
  // under --no-enable-prefix-caching are unshared per-sequence ("unique") blocks, and
  // overflowed pools always surface trailing "preempted" (RECOMPUTE) blocks.
  const sharedBlocksDisplay =
    input.enableApc && activeSeqs > 0 ? Math.min(sharedPrefixBlocks, totalBlocks) : 0;
  const preemptedDisplay = overflow > 0 ? Math.min(totalBlocks, Math.min(8, overflow)) : 0;
  const preemptStart = totalBlocks - preemptedDisplay;
  const effectiveSharedDisplay =
    overflow > 0 ? Math.min(sharedBlocksDisplay, preemptStart) : sharedBlocksDisplay;

  const blocks: BlockState[] = [];
  for (let i = 0; i < totalBlocks; i++) {
    if (overflow > 0 && i >= preemptStart) {
      blocks.push("preempted");
    } else if (i < effectiveSharedDisplay) {
      blocks.push("shared");
    } else if (i < usedBlocks) {
      blocks.push("unique");
    } else {
      blocks.push("free");
    }
  }

  return {
    sharedBlocksUsed,
    uniqueBlocksUsed,
    totalBlocksNeeded,
    usedBlocks,
    kvUsagePct,
    preemptions,
    blocks,
  };
}
