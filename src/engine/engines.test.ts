import { describe, expect, it } from "vitest";
import { calculateRamBudget } from "./m0RamBudget";
import { computeProbes, computeQueueMetrics } from "./m1Queue";
import {
  M3_ROOFLINE_CONFIGS,
  computeKvPool,
  computeUnitEconomics,
  simulatePagedAttention,
} from "./m3Vllm";
import {
  maskPostCallOutput,
  maskThaiPii,
  pickEppEndpoint,
  simulateFailover,
  validateThaiIdChecksum,
} from "./m4Gateway";
import {
  KEDA_SCALING_SPEC,
  calculateKedaDesiredReplicas,
  computeBurnRate,
  evaluatePrometheusAlerts,
} from "./m5Observability";
import { computeDodScore, simulateSiamShield } from "./m6Siamshield";

describe("Phase 2 simulator engines parity with handbook Python labs", () => {
  it("M0 RAM budget catches 16GB OOM trap (25.2 GB) vs Mock safe (6.36 GB)", () => {
    const oom = calculateRamBudget({ profile: "16gb", includeStack: true, vllmCpu05bPods: 0, vllmCpu15bPods: 2, mockVllmPods: 0 });
    expect(oom.totalRamGb).toBe(25.2);
    expect(oom.status).toBe("oom");

    const safe = calculateRamBudget({ profile: "16gb", includeStack: true, vllmCpu05bPods: 0, vllmCpu15bPods: 0, mockVllmPods: 2 });
    expect(safe.totalRamGb).toBe(6.36);
    expect(safe.status).toBe("safe");
  });

  it("M1 Bounded Queue & Probes separate /healthz 200 from /readyz 503", () => {
    const q = computeQueueMetrics({ arrivalRate: 50, maxConcurrent: 8, serviceSec: 0.5, bounded: true });
    expect(q.capacityRps).toBe(16);
    expect(q.shedRps).toBe(34);

    const p = computeProbes({ hfHomeWritable: false, inFlight: 8, maxConcurrent: 8, eventLoopAlive: true });
    expect(p.healthz).toBe(200);
    expect(p.readyz).toBe(503);
  });

  it("M3 KV-Cache Pool (3.135 -> 13.82 GiB, 4.41x), Config D FP8 & FinOps (27.1% / 54.3% HA, -45.7%)", () => {
    const bf16 = computeKvPool({ vramGib: 22.5, gpuUtil: 0.85, weightsGib: 14.19, overheadGib: 1.8, kvBytesPerToken: 57344 });
    expect(bf16.kvPoolGib).toBe(3.135);
    expect(bf16.kvTokens).toBeGreaterThanOrEqual(58600);

    const awq = computeKvPool({ vramGib: 22.5, gpuUtil: 0.92, weightsGib: 5.22, overheadGib: 1.66, kvBytesPerToken: 57344 });
    expect(awq.kvPoolGib).toBe(13.82);
    expect(awq.kvTokens).toBeGreaterThanOrEqual(258500);
    expect(awq.kvPoolGib / bf16.kvPoolGib).toBeCloseTo(4.41, 1);

    const cfgD = M3_ROOFLINE_CONFIGS.D;
    const fp8 = computeKvPool({ vramGib: cfgD.vramGib, gpuUtil: cfgD.gpuUtil, weightsGib: cfgD.weightsGib, overheadGib: cfgD.overheadGib, kvBytesPerToken: cfgD.kvBytesPerToken });
    expect(fp8.kvPoolGib).toBe(10.93);
    const econD = computeUnitEconomics({ gpuHourlyUsd: 0.85, peakTps: cfgD.finopsPeakTps, utilizationPct: 50, apiPricePer1M: 0.6 });
    expect(econD.breakEvenPct).toBe(37.8);

    const cfgB = M3_ROOFLINE_CONFIGS.B;
    expect(cfgB.c32TtftMs).toBe(1420);
    expect(cfgB.c32ItlMs).toBe(65.5);
    expect(cfgB.c32Tps).toBe(475);
    expect(cfgB.c32KvPct).toBe(24.4);
    expect(cfgB.c1Pass).toBe(false);
    expect(cfgB.defaultApc).toBe(true);
    const kvB = computeKvPool({ vramGib: cfgB.vramGib, gpuUtil: cfgB.gpuUtil, weightsGib: cfgB.weightsGib, overheadGib: cfgB.overheadGib, kvBytesPerToken: cfgB.kvBytesPerToken });
    expect(kvB.kvPoolGib).toBe(3.135);
    const econB = computeUnitEconomics({ gpuHourlyUsd: 0.85, peakTps: cfgB.finopsPeakTps, utilizationPct: 50, apiPricePer1M: 0.6 });
    expect(econB.breakEvenPct).toBe(82.8);

    const econ1x = computeUnitEconomics({ gpuHourlyUsd: 0.85, peakTps: 1450, utilizationPct: 50, apiPricePer1M: 0.6 });
    expect(econ1x.breakEvenPct).toBe(27.1);
    expect(econ1x.costPer1M).toBe(0.33);
    expect(econ1x.savingsPct).toBe(45.7);

    const econHa = computeUnitEconomics({ gpuHourlyUsd: 1.7, peakTps: 1450, utilizationPct: 50, apiPricePer1M: 0.6 });
    expect(econHa.breakEvenPct).toBe(54.3);

    const pa = simulatePagedAttention({ totalBlocks: 64, activeSeqs: 20, sharedPrefixBlocks: 16, uniqueBlocksPerSeq: 4, enableApc: false });
    expect(pa.preemptions).toBeGreaterThan(0);
  });

  it("M4 PDPA Modulo-11, NFKC/Thai-digit/contiguous IDs, post_call, EPP & Failover match pdpa_guardrail.py", () => {
    expect(validateThaiIdChecksum("1-1007-01234-56-1")).toBe(true);
    const masked = maskThaiPii("ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678");
    expect(masked.redactions).toBe(2);
    expect(masked.masked).toContain("<THAI_ID_REDACTED>");
    expect(masked.masked).toContain("<THAI_PHONE_REDACTED>");

    // Contiguous Thai script without whitespace & obfuscated Thai digits + zero-width + en-dash
    const contiguous = maskThaiPii("เลขบัตร1100701234561ครับ");
    expect(contiguous.redactions).toBe(1);
    expect(contiguous.masked).toBe("เลขบัตร<THAI_ID_REDACTED>ครับ");

    const obfuscated = maskThaiPii("ลูกค้า ๑–๑๐๐๗–\u200b๐๑๒๓๔–๕๖–๑ โทร ๐๘๑-๒๓๔-๕๖๗๘");
    expect(obfuscated.redactions).toBe(2);
    expect(obfuscated.masked).toContain("<THAI_ID_REDACTED>");
    expect(obfuscated.masked).toContain("<THAI_PHONE_REDACTED>");

    const post = maskPostCallOutput("ตอบกลับ: เลขบัตร1100701234561ครับ");
    expect(post.outputRedactions).toBe(1);
    expect(post.hook).toBe("async_post_call_success_hook");

    const shed = pickEppEndpoint(
      [
        { id: "vllm-primary-svc", prefixHitRatio: 0.8, waitingQueue: 10, kvCacheUsage: 0.91 },
        { id: "vllm-secondary-svc", prefixHitRatio: 0.7, waitingQueue: 18, kvCacheUsage: 0.89 },
      ],
      "Sheddable",
    );
    expect(shed.shed429).toBe(true);

    const fo = simulateFailover({ primaryLatencyMs: 5000, primaryHttp503: false });
    expect(fo.fallbackTriggered).toBe(true);
    expect(fo.routedBackend).toBe("vllm-secondary-svc");
  });

  it("M5 KEDA Dual-Trigger (1, 18, 0.94 -> desired=3, 300s damping), DCGM Hardware Alerts & Burn Rate 14.4x", () => {
    const k = calculateKedaDesiredReplicas({ currentReplicas: 1, waitingQueue: 18, kvCacheUsage: 0.94 });
    expect(k).toEqual({ desired: 3, t1: 4, t2: 2 });
    expect(KEDA_SCALING_SPEC.stabilizationWindowSeconds).toBe(300);
    expect(evaluatePrometheusAlerts({ kvCacheUsage: 0.94, preemptionsTotal: 6, ttftP95Ms: 2950 })).toHaveLength(3);
    expect(
      evaluatePrometheusAlerts({
        kvCacheUsage: 0.2,
        preemptionsTotal: 0,
        ttftP95Ms: 380,
        xidErrors: 31,
        eccDbeIncrease5m: 1,
        clockThrottleReasons: 4,
      }),
    ).toEqual([
      "NvidiaGPUXidErrorCritical",
      "NvidiaGPUECCDoubleBitErrorCritical",
      "NvidiaGPUClockThrottleWarning",
    ]);
    expect(computeBurnRate(1.44, 99.9)).toBe(14.4);
  });

  it("M6 SiamShield Perfect Storm, Rule 10 transient split, T_step(2048) & 5-DoD Auto-Fail override", () => {
    const s = simulateSiamShield({ batchFlood: true, piiAttack: true, primaryBlackhole: true, kvSurge: true });
    expect(s.piiLeaks).toBe(0);
    expect(s.batchShed429).toBe(5);
    expect(s.eppShedBatch).toBe(true);
    expect(s.failoverTriggered).toBe(true);
    expect(s.desiredReplicas).toBe(3);
    expect(s.steadyStateTtftMs).toBe(640);
    expect(s.realtimeItlMs).toBe(23.8);
    expect(s.transientFailoverTtftRangeMs).toEqual([3100, 3600]);
    expect(s.chunkedPrefillStepMs.chunk2048).toEqual([260, 380]);
    expect(s.realtimeSloPass).toBe(true);

    const dodFail = computeDodScore({ dod1: "strong", dod2: "strong", dod3: "strong", dod4: "strong", dod5: "strong" }, { af_pdpa: true });
    expect(dodFail.total).toBe(100);
    expect(dodFail.passed).toBe(false);
    expect(dodFail.label).toBe("AUTO-FAIL");
  });
});
