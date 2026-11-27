import { describe, expect, it } from "vitest";
import { calculateRamBudget } from "./m0RamBudget";
import { computeProbes, computeQueueMetrics } from "./m1Queue";
import { computeKvPool, computeUnitEconomics, simulatePagedAttention } from "./m3Vllm";
import { maskThaiPii, pickEppEndpoint, simulateFailover, validateThaiIdChecksum } from "./m4Gateway";
import { calculateKedaDesiredReplicas, computeBurnRate, evaluatePrometheusAlerts } from "./m5Observability";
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

  it("M3 KV-Cache Pool (16.00 GB, 4.76x) & Unit Economics (27.1% break-even, $0.33/1M)", () => {
    const kv = computeKvPool({ vramGb: 24, gpuUtil: 0.92, weightsGb: 4.42, overheadGb: 1.66, kvBytesPerToken: 57344 });
    expect(kv.kvPoolGb).toBe(16);
    expect(kv.kvTokens).toBeGreaterThanOrEqual(299000);

    const econ = computeUnitEconomics({ gpuHourlyUsd: 0.85, peakTps: 1450, utilizationPct: 50, apiPricePer1M: 0.6 });
    expect(econ.breakEvenPct).toBe(27.1);
    expect(econ.costPer1M).toBe(0.33);

    const pa = simulatePagedAttention({ totalBlocks: 64, activeSeqs: 20, sharedPrefixBlocks: 16, uniqueBlocksPerSeq: 4, enableApc: false });
    expect(pa.preemptions).toBeGreaterThan(0);
  });

  it("M4 PDPA Modulo-11, EPP Scoring & Failover match pdpa_guardrail.py + app.py", () => {
    expect(validateThaiIdChecksum("1-1007-01234-56-1")).toBe(true);
    const masked = maskThaiPii("ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678");
    expect(masked.redactions).toBe(2);
    expect(masked.masked).toContain("<THAI_ID_REDACTED>");
    expect(masked.masked).toContain("<THAI_PHONE_REDACTED>");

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

  it("M5 KEDA Dual-Trigger (1, 18, 0.94 -> t1=4, t2=2, desired=3) & Burn Rate 14.4x", () => {
    const k = calculateKedaDesiredReplicas({ currentReplicas: 1, waitingQueue: 18, kvCacheUsage: 0.94 });
    expect(k).toEqual({ desired: 3, t1: 4, t2: 2 });
    expect(evaluatePrometheusAlerts({ kvCacheUsage: 0.94, preemptionsTotal: 6, ttftP95Ms: 2950 })).toHaveLength(3);
    expect(computeBurnRate(1.44, 99.9)).toBe(14.4);
  });

  it("M6 SiamShield Perfect Storm & 5-DoD Auto-Fail override", () => {
    const s = simulateSiamShield({ batchFlood: true, piiAttack: true, primaryBlackhole: true, kvSurge: true });
    expect(s.piiLeaks).toBe(0);
    expect(s.batchShed429).toBe(5);
    expect(s.eppShedBatch).toBe(true);
    expect(s.failoverTriggered).toBe(true);
    expect(s.desiredReplicas).toBe(3);
    expect(s.realtimeSloPass).toBe(true);

    const dodFail = computeDodScore({ dod1: "strong", dod2: "strong", dod3: "strong", dod4: "strong", dod5: "strong" }, { af_pdpa: true });
    expect(dodFail.total).toBe(100);
    expect(dodFail.passed).toBe(false);
    expect(dodFail.label).toBe("AUTO-FAIL");
  });
});
