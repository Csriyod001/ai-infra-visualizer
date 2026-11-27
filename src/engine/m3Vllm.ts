export interface KvPoolInput {
  vramGb: number;
  gpuUtil: number;
  weightsGb: number;
  overheadGb: number;
  kvBytesPerToken: number;
}

export function computeKvPool(input: KvPoolInput): { kvPoolGb: number; kvTokens: number } {
  const kvPoolGb = Math.max(0, input.vramGb * input.gpuUtil - input.weightsGb - input.overheadGb);
  const kvTokens = Math.floor((kvPoolGb * 1024 ** 3) / input.kvBytesPerToken);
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
  const util = Math.max(0.01, input.utilizationPct / 100);
  const denom = Math.max(1, input.peakTps) * 3600;
  const costPer1M = (input.gpuHourlyUsd * 1_000_000) / (denom * util);
  const breakEvenPct = ((input.gpuHourlyUsd * 1_000_000) / (denom * Math.max(0.01, input.apiPricePer1M))) * 100;
  const savingsPct = ((input.apiPricePer1M - costPer1M) / Math.max(0.01, input.apiPricePer1M)) * 100;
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
  const sharedBlocksUsed = input.enableApc
    ? input.sharedPrefixBlocks
    : input.sharedPrefixBlocks * input.activeSeqs;
  const uniqueBlocksUsed = input.uniqueBlocksPerSeq * input.activeSeqs;
  const totalBlocksNeeded = sharedBlocksUsed + uniqueBlocksUsed;
  const overflow = Math.max(0, totalBlocksNeeded - input.totalBlocks);
  const usedBlocks = Math.min(input.totalBlocks, totalBlocksNeeded);
  const kvUsagePct = Math.min(100, Math.round((totalBlocksNeeded / Math.max(1, input.totalBlocks)) * 100));
  const preemptions = overflow > 0 ? Math.ceil(overflow / Math.max(1, input.uniqueBlocksPerSeq)) : 0;

  const blocks: BlockState[] = [];
  for (let i = 0; i < input.totalBlocks; i++) {
    if (i < Math.min(sharedBlocksUsed, input.totalBlocks)) {
      blocks.push("shared");
    } else if (i < usedBlocks) {
      blocks.push(overflow > 0 && i >= input.totalBlocks - Math.min(8, overflow) ? "preempted" : "unique");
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
