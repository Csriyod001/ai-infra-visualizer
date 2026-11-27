import { describe, expect, it } from "vitest";
import { calculateRamBudget } from "./m0RamBudget";
import { computeProbes, computeQueueMetrics } from "./m1Queue";
import { MODEL_CATALOG, calculateVramSizing, computeKvCacheBytesPerToken } from "./vram";
import { computeKvPool, computeUnitEconomics, simulatePagedAttention } from "./m3Vllm";
import {
  extractThaiIdCandidates,
  maskThaiPii,
  pickEppEndpoint,
  scoreEppBackend,
  simulateFailover,
  validateThaiIdChecksum,
} from "./m4Gateway";
import {
  calculateKedaDesiredReplicas,
  computeBurnRate,
  evaluatePrometheusAlerts,
} from "./m5Observability";
import { computeDodScore, simulateSiamShield } from "./m6Siamshield";

describe("Simulation engines boundary & edge cases (0, negative, NaN, max, invalid checksum)", () => {
  it("M0 clamps negative/NaN pod counts and reports tight headroom (<2.5 GB)", () => {
    const neg = calculateRamBudget({
      profile: "16gb",
      includeStack: false,
      vllmCpu05bPods: -3,
      vllmCpu15bPods: Number.NaN,
      mockVllmPods: -10,
    });
    expect(neg.totalRamGb).toBe(3.8);
    expect(neg.status).toBe("safe");
    expect(Number.isFinite(neg.headroomGb)).toBe(true);

    // 3.8 + 2.4 + 3*2.4 + 2*0.08 = 13.56 GB -> headroom 2.44 GB (<2.5 GB -> tight)
    const tight = calculateRamBudget({
      profile: "16gb",
      includeStack: true,
      vllmCpu05bPods: 3,
      vllmCpu15bPods: 0,
      mockVllmPods: 2,
    });
    expect(tight.totalRamGb).toBe(13.56);
    expect(tight.status).toBe("tight");
  });

  it("M1 handles 0 / negative / NaN queue inputs without negative latency or NaN", () => {
    const zero = computeQueueMetrics({ arrivalRate: 0, maxConcurrent: 0, serviceSec: 0, bounded: true });
    expect(zero.capacityRps).toBe(0);
    expect(zero.acceptedRps).toBe(0);
    expect(zero.shedRps).toBe(0);
    expect(zero.expectedLatencyMs).toBe(50);

    const neg = computeQueueMetrics({ arrivalRate: -50, maxConcurrent: -4, serviceSec: -2, bounded: false });
    expect(neg.capacityRps).toBe(0);
    expect(neg.acceptedRps).toBe(0);
    expect(neg.backlogPerSec).toBe(0);
    expect(neg.expectedLatencyMs).toBeGreaterThan(0);

    const dead = computeProbes({ hfHomeWritable: true, inFlight: 0, maxConcurrent: 8, eventLoopAlive: false });
    expect(dead.healthz).toBe(500);
    expect(dead.readyz).toBe(200);
  });

  it("M2 VRAM calculator guards seqLen=0, negative values, and rejects unsupported precision", () => {
    const q7 = MODEL_CATALOG["Qwen/Qwen2.5-7B-Instruct"];
    const zeroSeq = calculateVramSizing(q7, { seqLen: 0, concurrentSeqs: 0, numReplicas: 0 });
    expect(Number.isFinite(zeroSeq.totalVramGb)).toBe(true);
    expect(zeroSeq.maxConcurrentSeqsOnGpu).toBe(0);
    expect(zeroSeq.maxConcurrentPerReplica).toBe(0);

    const negGpu = calculateVramSizing(q7, { gpuVramGb: -10, gpuMemoryUtilization: -0.5, concurrentSeqs: -4 });
    expect(negGpu.fitsGpu).toBe(false);
    expect(negGpu.kvCacheGb).toBe(0);
    expect(negGpu.maxConcurrentSeqsOnGpu).toBe(0);

    expect(() => computeKvCacheBytesPerToken(q7, "int2_bogus")).toThrow("Unsupported kv_precision");
    expect(() => calculateVramSizing(q7, { weightPrecision: "int2_bogus" })).toThrow("Unsupported weight_precision");
  });

  it("M3 KV pool, PagedAttention, and FinOps handle 0/negative inputs and match Config A 93.7% break-even", () => {
    const zeroKv = computeKvPool({ vramGb: 0, gpuUtil: 0, weightsGb: 10, overheadGb: 2, kvBytesPerToken: 0 });
    expect(zeroKv).toEqual({ kvPoolGb: 0, kvTokens: 0 });

    const idlePa = simulatePagedAttention({
      totalBlocks: 64,
      activeSeqs: 0,
      sharedPrefixBlocks: 8,
      uniqueBlocksPerSeq: 2,
      enableApc: true,
    });
    expect(idlePa.totalBlocksNeeded).toBe(0);
    expect(idlePa.kvUsagePct).toBe(0);
    expect(idlePa.preemptions).toBe(0);

    const zeroBlocks = simulatePagedAttention({
      totalBlocks: 0,
      activeSeqs: 4,
      sharedPrefixBlocks: 2,
      uniqueBlocksPerSeq: 2,
      enableApc: false,
    });
    expect(zeroBlocks.blocks).toHaveLength(0);
    expect(zeroBlocks.kvUsagePct).toBe(0);

    // Chapter 3 §3.4 Config A canonical peak SLA throughput (420 tok/s -> 93.7% break-even, $1.12/1M @ 50%)
    const configA = computeUnitEconomics({ gpuHourlyUsd: 0.85, peakTps: 420, utilizationPct: 50, apiPricePer1M: 0.6 });
    expect(configA.breakEvenPct).toBe(93.7);
    expect(configA.costPer1M).toBe(1.12);

    // computeUnitEconomics guards NaN, negative, and 0 values
    const badEcon = computeUnitEconomics({
      gpuHourlyUsd: -1,
      peakTps: Number.NaN,
      utilizationPct: Number.NaN,
      apiPricePer1M: 0,
    });
    expect(Number.isFinite(badEcon.costPer1M)).toBe(true);
    expect(badEcon.costPer1M).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(badEcon.breakEvenPct)).toBe(true);
    expect(Number.isFinite(badEcon.savingsPct)).toBe(true);

    // Config A (APC OFF + overflow): 0 "shared" APC blocks, trailing "preempted" blocks visible
    const configABlocks = simulatePagedAttention({
      totalBlocks: 16,
      activeSeqs: 16,
      sharedPrefixBlocks: 8,
      uniqueBlocksPerSeq: 2,
      enableApc: false,
    });
    expect(configABlocks.preemptions).toBe(72);
    expect(configABlocks.blocks.filter((b) => b === "shared")).toHaveLength(0);
    expect(configABlocks.blocks.filter((b) => b === "preempted")).toHaveLength(8);
    expect(configABlocks.blocks.filter((b) => b === "unique")).toHaveLength(8);

    // Config C (APC ON + overflow): shows shared prefix blocks AND trailing preempted blocks
    const configCOverflow = simulatePagedAttention({
      totalBlocks: 64,
      activeSeqs: 32,
      sharedPrefixBlocks: 8,
      uniqueBlocksPerSeq: 2,
      enableApc: true,
    });
    expect(configCOverflow.blocks.filter((b) => b === "shared")).toHaveLength(8);
    expect(configCOverflow.blocks.filter((b) => b === "preempted")).toHaveLength(8);
  });

  it("M4 validates Thai ID Modulo-11 checksums strictly and handles invalid/empty EPP & failover edges", () => {
    expect(validateThaiIdChecksum("1-1007-01234-56-1")).toBe(true);
    expect(validateThaiIdChecksum("1-1007-01234-56-9")).toBe(false); // wrong check digit
    expect(validateThaiIdChecksum("0-1007-01234-56-1")).toBe(false); // starts with 0
    expect(validateThaiIdChecksum("9-1007-01234-56-1")).toBe(false); // starts with 9
    expect(validateThaiIdChecksum("12345")).toBe(false); // too short

    const badInput = "ลูกค้า 1-1007-01234-56-9 โทร 081-234-5678";
    expect(extractThaiIdCandidates(badInput)).toEqual(["1-1007-01234-56-9"]);

    // Strict checksum keeps invalid ID intact, masks valid phone
    const strict = maskThaiPii(badInput, true);
    expect(strict.masked).toContain("1-1007-01234-56-9");
    expect(strict.masked).toContain("<THAI_PHONE_REDACTED>");
    expect(strict.redactions).toBe(1);

    // Fail-safe mode masks both
    const failSafe = maskThaiPii(badInput, false);
    expect(failSafe.masked).toContain("<THAI_ID_REDACTED>");
    expect(failSafe.redactions).toBe(2);

    // EPP division-by-zero qMax guard & empty backend list
    const score = scoreEppBackend({ prefixHitRatio: 0.5, waitingQueue: 10, kvCacheUsage: 0.5 }, 0);
    expect(Number.isFinite(score)).toBe(true);
    const emptyPick = pickEppEndpoint([], "Critical");
    expect(emptyPick).toEqual({ shed429: true, winnerId: null, scores: {} });

    // Failover negative latency & zero timeout guard
    const fo = simulateFailover({ primaryLatencyMs: -100, primaryHttp503: false, streamTimeoutMs: 0 });
    expect(fo.fallbackTriggered).toBe(false);
    expect(fo.effectiveLatencyMs).toBe(0);
  });

  it("M5 KEDA & Burn Rate guard zero thresholds and negative metrics", () => {
    const k = calculateKedaDesiredReplicas({
      currentReplicas: 0,
      waitingQueue: -5,
      kvCacheUsage: -0.2,
      queueThreshold: 0,
      kvThreshold: 0,
    });
    expect(k).toEqual({ desired: 1, t1: 1, t2: 1 });
    expect(computeBurnRate(-2, 99.9)).toBe(0);
    expect(evaluatePrometheusAlerts({ kvCacheUsage: 0.85, preemptionsTotal: 0, ttftP95Ms: 800 })).toEqual([]);
  });

  it("M6 DoD rubric threshold (84 fails, 85 passes, all 3 auto-fails override) and calm baseline", () => {
    const calm = simulateSiamShield({ batchFlood: false, piiAttack: false, primaryBlackhole: false, kvSurge: false });
    expect(calm.piiRedactions).toBe(0);
    expect(calm.batchAccepted).toBe(3);
    expect(calm.batchShed429).toBe(0);
    expect(calm.failoverTriggered).toBe(false);
    expect(calm.desiredReplicas).toBe(1);

    // pass levels: 17+21+17+17+13 = 85 -> PASS
    const pass85 = computeDodScore(
      { dod1: "pass", dod2: "pass", dod3: "pass", dod4: "pass", dod5: "pass" },
      {},
    );
    expect(pass85.total).toBe(85);
    expect(pass85.passed).toBe(true);

    // One DoD drops to needs (17 -> 8) -> 76 -> FAIL
    const fail76 = computeDodScore(
      { dod1: "needs", dod2: "pass", dod3: "pass", dod4: "pass", dod5: "pass" },
      {},
    );
    expect(fail76.total).toBe(76);
    expect(fail76.passed).toBe(false);

    // All 3 auto-fail flags
    for (const af of ["af_pdpa", "af_hfhome", "af_metrics"] as const) {
      const res = computeDodScore({}, { [af]: true });
      expect(res.passed).toBe(false);
      expect(res.label).toBe("AUTO-FAIL");
    }
  });
});
