export interface KvPoolInput {
  vramGib: number;
  gpuUtil: number;
  weightsGib: number;
  overheadGib: number;
  kvBytesPerToken: number;
}

export function computeKvPool(input: KvPoolInput): { kvPoolGib: number; kvTokens: number } {
  const vramGib = Number.isFinite(input.vramGib) ? Math.max(0, input.vramGib) : 0;
  const gpuUtil = Number.isFinite(input.gpuUtil) ? Math.min(1, Math.max(0, input.gpuUtil)) : 0;
  const weightsGib = Number.isFinite(input.weightsGib) ? Math.max(0, input.weightsGib) : 0;
  const overheadGib = Number.isFinite(input.overheadGib) ? Math.max(0, input.overheadGib) : 0;
  const kvPoolGib = Math.max(0, vramGib * gpuUtil - weightsGib - overheadGib);
  const kvTokens =
    Number.isFinite(input.kvBytesPerToken) && input.kvBytesPerToken > 0
      ? Math.floor((kvPoolGib * 1024 ** 3) / input.kvBytesPerToken)
      : 0;
  return { kvPoolGib: Math.round(kvPoolGib * 1000) / 1000, kvTokens };
}

export interface M3RooflineConfig {
  id: "A" | "B" | "C" | "D";
  label: string;
  vramGib: number;
  gpuUtil: number;
  weightsGib: number;
  overheadGib: number;
  kvBytesPerToken: number;
  decodeFloorMs: number;
  c1TtftMs: number;
  c1ItlMs: number;
  c1Pass: boolean;
  c32TtftMs: number;
  c32ItlMs: number;
  c32Tps: number;
  finopsPeakTps: number;
  c32KvPct: number;
  totalBlocks: number;
  defaultApc: boolean;
}

/** Canonical L4 (300 GB/s GDDR6, 22.50 GiB ECC-usable) configs from run_benchmark_suite.sh */
export const M3_ROOFLINE_CONFIGS: Record<"A" | "B" | "C" | "D", M3RooflineConfig> = {
  A: {
    id: "A",
    label: "Config A: BF16-NoAPC",
    vramGib: 22.5,
    gpuUtil: 0.85,
    weightsGib: 14.19,
    overheadGib: 1.8,
    kvBytesPerToken: 57344,
    decodeFloorMs: 50.8,
    c1TtftMs: 310,
    c1ItlMs: 55.5,
    c1Pass: false,
    c32TtftMs: 6120,
    c32ItlMs: 96.0,
    c32Tps: 315.0,
    finopsPeakTps: 225.0,
    c32KvPct: 100.0,
    totalBlocks: 16,
    defaultApc: false,
  },
  B: {
    id: "B",
    label: "Config B: BF16+APC",
    vramGib: 22.5,
    gpuUtil: 0.85,
    weightsGib: 14.19,
    overheadGib: 1.8,
    kvBytesPerToken: 57344,
    decodeFloorMs: 50.8,
    c1TtftMs: 310,
    c1ItlMs: 55.5,
    c1Pass: false,
    c32TtftMs: 1420,
    c32ItlMs: 65.5,
    c32Tps: 475.0,
    finopsPeakTps: 475.0,
    c32KvPct: 24.4,
    totalBlocks: 16,
    defaultApc: true,
  },
  C: {
    id: "C",
    label: "Config C: AWQ+APC+Tune",
    vramGib: 22.5,
    gpuUtil: 0.92,
    weightsGib: 5.22,
    overheadGib: 1.66,
    kvBytesPerToken: 57344,
    decodeFloorMs: 18.67,
    c1TtftMs: 195,
    c1ItlMs: 22.0,
    c1Pass: true,
    c32TtftMs: 640,
    c32ItlMs: 23.8,
    c32Tps: 1450.0,
    finopsPeakTps: 1450.0,
    c32KvPct: 5.5,
    totalBlocks: 64,
    defaultApc: true,
  },
  D: {
    id: "D",
    label: "Config D: FP8+FP8KV",
    vramGib: 22.5,
    gpuUtil: 0.92,
    weightsGib: 8.11,
    overheadGib: 1.66,
    kvBytesPerToken: 28672,
    decodeFloorMs: 27.0,
    c1TtftMs: 220,
    c1ItlMs: 28.5,
    c1Pass: true,
    c32TtftMs: 680,
    c32ItlMs: 29.2,
    c32Tps: 1040.0,
    finopsPeakTps: 1040.0,
    c32KvPct: 3.3,
    totalBlocks: 64,
    defaultApc: true,
  },
};

export const M3_FINOPS_CONSTANTS = {
  singleL4HourlyUsd: 0.85,
  ha2xL4HourlyUsd: 1.7,
  managedApiPer1M: 0.6,
  platformTcoPctRange: [15, 25] as const,
  serverless2026Range: [0.05, 0.2] as const,
} as const;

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
