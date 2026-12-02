import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MODULE_TOPOLOGIES } from "@/components/visualizer/moduleTopologies";
import { getSectionPresetSuggestion } from "@/lib/sectionPresets";
import { calculateRamBudget } from "./m0RamBudget";
import { M0_SCENARIOS, buildM0TraceSession } from "./m0Trace";
import { computeProbes, computeQueueMetrics } from "./m1Queue";
import { M1_SCENARIOS, buildM1TraceSession } from "./m1Trace";
import { M2_SCENARIOS, buildM2TraceSession } from "./m2Trace";
import { computeKvPool, computeUnitEconomics, simulatePagedAttention } from "./m3Vllm";
import { M3_SCENARIOS, buildM3TraceSession, computePrefixHashChain } from "./m3Trace";
import { maskThaiPii, pickEppEndpoint, simulateFailover, validateThaiIdChecksum } from "./m4Gateway";
import { M4_SCENARIOS, buildM4TraceSession } from "./m4Trace";
import { calculateKedaDesiredReplicas, computeBurnRate } from "./m5Observability";
import { M5_SCENARIOS, buildM5TraceSession } from "./m5Trace";
import { simulateSiamShield } from "./m6Siamshield";
import { M6_SCENARIOS, buildM6TraceSession } from "./m6Trace";
import { evaluateDraSelector, simulateKueueCohort } from "./m7Training";
import { M7_SCENARIOS, buildM7TraceSession } from "./m7Trace";
import { buildChapterTraceSession, getChapterScenarios, hasChapterTrace } from "./traceRegistry";
import { materializeGraphStateAtStep } from "./traceSchema";
import { calculateVramSizing, MODEL_CATALOG } from "./vram";

describe("Packet Tracer M4 & M6 trace engines parity", () => {
  it("builds all 8 M4 scenarios with handbook codeRefs, Thai narration, and engine parity", () => {
    expect(M4_SCENARIOS).toHaveLength(8);

    for (const sc of M4_SCENARIOS) {
      const session = buildM4TraceSession(sc.id);
      expect(session.chapterId).toBe("m4");
      expect(session.events.length).toBeGreaterThanOrEqual(1);
      for (const ev of session.events) {
        expect(ev.narrationTh.trim().length).toBeGreaterThan(5);
        expect(ev.codeRef?.file).toMatch(/^\.\.\/handbook\/labs\/m4-gateway\//);
      }
    }

    // Scenario 2: PDPA -> Redis Cache Hit parity
    const pdpaCache = buildM4TraceSession("m4-pdpa-cache-hit");
    const expectedPdpa = maskThaiPii("ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678", false);
    expect(pdpaCache.events[0].pdu?.after).toMatchObject({
      prompt: expectedPdpa.masked,
      redactions: expectedPdpa.redactions,
    });
    expect(pdpaCache.events[1].status).toBe("cached");

    // Scenario 3: Strict Modulo-11 parity
    const strict = buildM4TraceSession("m4-strict-mod11");
    expect(validateThaiIdChecksum("1-1007-01234-56-9")).toBe(false);
    const expectedStrict = maskThaiPii("ลูกค้า 1-1007-01234-56-9 โทร 081-234-5678", true);
    expect(strict.events[0].pdu?.after).toMatchObject({
      prompt: expectedStrict.masked,
      candidateChecksumValid: false,
      redactions: expectedStrict.redactions,
    });

    // Scenario 5: EPP Sheddable 429 parity
    const eppShed = buildM4TraceSession("m4-epp-sheddable-429");
    const expectedEpp = pickEppEndpoint(
      [
        { id: "vllm-primary-svc", prefixHitRatio: 0.8, waitingQueue: 10, kvCacheUsage: 0.91 },
        { id: "vllm-secondary-svc", prefixHitRatio: 0.7, waitingQueue: 18, kvCacheUsage: 0.89 },
      ],
      "Sheddable",
      0.85,
    );
    expect(eppShed.events[1].status).toBe("shed_429");
    expect(eppShed.events[1].pdu?.after).toMatchObject({
      shed429: expectedEpp.shed429,
      httpStatus: 429,
    });

    // Scenario 6: Failover 503 parity
    const fo = buildM4TraceSession("m4-failover-503");
    const expectedFo = simulateFailover({ primaryLatencyMs: 3500, primaryHttp503: true, streamTimeoutMs: 3000 });
    expect(fo.events[2].status).toBe("failover");
    expect(fo.events[2].pdu?.after).toMatchObject({
      routedBackend: expectedFo.routedBackend,
      totalFailoverMs: expectedFo.effectiveLatencyMs,
    });

    // Scenario 7: Zero-Trust NetworkPolicy DROP spawns rogue-client on step 1
    const zt = buildM4TraceSession("m4-zero-trust-drop");
    const m4Base = MODULE_TOPOLOGIES.m4;
    const ztStep0 = materializeGraphStateAtStep(m4Base.nodes, m4Base.edges, zt.events, 0);
    expect(ztStep0.nodes).toHaveLength(5);
    const ztStep1 = materializeGraphStateAtStep(m4Base.nodes, m4Base.edges, zt.events, 1);
    expect(ztStep1.nodes).toHaveLength(6);
    expect(ztStep1.activeEvent?.status).toBe("dropped");
    expect(ztStep1.activeEvent?.plane).toBe("security");
  });

  it("builds M6 Normal & Perfect Storm sessions matching simulateSiamShield + KEDA 1->3 dynamic pod spawn", () => {
    expect(M6_SCENARIOS).toHaveLength(2);

    const storm = buildM6TraceSession("m6-perfect-storm");
    const sim = simulateSiamShield({
      batchFlood: true,
      piiAttack: true,
      primaryBlackhole: true,
      kvSurge: true,
    });
    const keda = calculateKedaDesiredReplicas({ currentReplicas: 1, waitingQueue: 18, kvCacheUsage: 0.91 });
    expect(keda.desired).toBe(3);

    expect(storm.events[0].pdu?.after).toMatchObject({
      maskedPrompt: sim.maskedPrompt,
      piiLeaks: 0,
    });
    expect(storm.events[1].pdu?.after).toMatchObject({
      batchShed429: sim.batchShed429,
      httpStatus: 429,
    });
    expect(storm.events[2].pdu?.after).toMatchObject({
      routedBackend: sim.routedBackend,
      realtimeTtftMs: sim.realtimeTtftMs,
      realtimeSloPass: true,
    });

    // Deterministic graph materialization: Step 0 has 4 nodes (preserves smoke.spec.ts), Step 4 spawns pool-2 & pool-3 (6 nodes), Reset -> 4 nodes
    const m6Base = MODULE_TOPOLOGIES.m6;
    const step0 = materializeGraphStateAtStep(m6Base.nodes, m6Base.edges, storm.events, 0);
    expect(step0.nodes).toHaveLength(4);

    const step4 = materializeGraphStateAtStep(m6Base.nodes, m6Base.edges, storm.events, 4);
    expect(step4.nodes).toHaveLength(6);
    expect(step4.nodes.map((n) => n.id)).toEqual(
      expect.arrayContaining(["rt", "bt", "gw", "pool", "pool-2", "pool-3"]),
    );

    const backTo0 = materializeGraphStateAtStep(m6Base.nodes, m6Base.edges, storm.events, 0);
    expect(backTo0.nodes).toHaveLength(4);
  });
});

describe("Packet Tracer Round 2: M0, M1, M2, M3, M5 parity, spawns, and sandbox", () => {
  it("registers all 8 chapters M0-M7 in traceRegistry", () => {
    for (const ch of ["m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7"]) {
      expect(hasChapterTrace(ch)).toBe(true);
      expect(getChapterScenarios(ch).length).toBeGreaterThanOrEqual(2);
      const sess = buildChapterTraceSession(ch);
      expect(sess).not.toBeNull();
      expect(sess!.events.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("M7 traces match Kueue Cohort, DRA v1 CEL, and Slurm Requeue parity with handbook codeRefs", () => {
    expect(M7_SCENARIOS).toHaveLength(3);
    const kueueSess = buildM7TraceSession("m7-kueue-borrow-preempt");
    const borrowed = simulateKueueCohort({ trainingDemandGpus: 0, researchDemandGpus: 6 });
    expect(kueueSess.events[0].pdu?.after).toMatchObject({
      researchAllocated: borrowed.researchAllocated,
      utilizationPct: 100,
    });
    expect(kueueSess.events[2].pdu?.after).toMatchObject({ exitCode: 143 });
    expect(kueueSess.events[0].codeRef?.file).toMatch(/^\.\.\/handbook\/labs\/m7-cluster-training\//);

    const draSess = buildM7TraceSession("m7-dra-cel-select");
    const dra = evaluateDraSelector({
      minMemoryGi: 20,
      driverFilter: "gpu.nvidia.com",
      requireMig: false,
      apiVersion: "resource.k8s.io/v1",
    });
    expect(draSess.events[1].pdu?.after).toMatchObject({
      matchedCount: dra.matchedCount,
      boundDevice: "NVIDIA L4",
    });
  });

  it("M0 traces match calculateRamBudget (6.36 GB safe vs 25.2 GB OOM) and preserve 4 Step-0 nodes", () => {
    expect(M0_SCENARIOS).toHaveLength(4);
    const base = MODULE_TOPOLOGIES.m0;

    const safeSess = buildM0TraceSession("m0-16gb-safe");
    const safeVec = calculateRamBudget({ profile: "16gb", includeStack: true, vllmCpu05bPods: 0, vllmCpu15bPods: 0, mockVllmPods: 2 });
    expect(safeSess.events[1].pdu?.after).toMatchObject({ totalRamGb: safeVec.totalRamGb, status: "safe" });

    const oomSess = buildM0TraceSession("m0-16gb-oom-trap");
    const oomVec = calculateRamBudget({ profile: "16gb", includeStack: true, vllmCpu05bPods: 0, vllmCpu15bPods: 2, mockVllmPods: 0 });
    expect(oomSess.events[1].pdu?.after).toMatchObject({ totalRamGb: oomVec.totalRamGb, status: "oom" });
    expect(materializeGraphStateAtStep(base.nodes, base.edges, oomSess.events, 0).nodes).toHaveLength(4);
  });

  it("M1 traces match computeQueueMetrics & computeProbes and spawn Trivy/Tofu only on Step >= 1", () => {
    expect(M1_SCENARIOS).toHaveLength(6);
    const base = MODULE_TOPOLOGIES.m1;

    const burst = buildM1TraceSession("m1-bounded-429-vs-zombie");
    const qVec = computeQueueMetrics({ arrivalRate: 50, maxConcurrent: 8, serviceSec: 0.5, bounded: true });
    expect(burst.events[1].pdu?.after).toMatchObject({ acceptedRps: qVec.acceptedRps, shedRps: qVec.shedRps });

    const hf = buildM1TraceSession("m1-unmount-hf-home");
    const pVec = computeProbes({ hfHomeWritable: false, inFlight: 8, maxConcurrent: 8, eventLoopAlive: true });
    expect(hf.events[1].pdu?.after).toMatchObject({ healthz: pVec.healthz, readyz: pVec.readyz });

    const trivy = buildM1TraceSession("m1-trivy-ci-gate");
    expect(materializeGraphStateAtStep(base.nodes, base.edges, trivy.events, 0).nodes).toHaveLength(4);
    expect(materializeGraphStateAtStep(base.nodes, base.edges, trivy.events, 1).nodes).toHaveLength(5);

    const tofu = buildM1TraceSession("m1-opentofu-2stage");
    expect(materializeGraphStateAtStep(base.nodes, base.edges, tofu.events, 0).nodes).toHaveLength(4);
    expect(materializeGraphStateAtStep(base.nodes, base.edges, tofu.events, 1).nodes).toHaveLength(6);
  });

  it("M2 traces match calculateVramSizing for 4x Time-Slicing --enforce-eager and PriorityClass spawn", () => {
    expect(M2_SCENARIOS).toHaveLength(5);
    const base = MODULE_TOPOLOGIES.m2;

    const tsOff = buildM2TraceSession("m2-timeslicing-eager", { enforceEager: false, numReplicas: 4 });
    const tsOn = buildM2TraceSession("m2-timeslicing-eager", { enforceEager: true, numReplicas: 4 });
    const vOff = calculateVramSizing(MODEL_CATALOG["Qwen/Qwen2.5-0.5B-Instruct"], {
      weightPrecision: "bf16",
      kvPrecision: "fp16",
      seqLen: 2048,
      concurrentSeqs: 8,
      gpuVramGib: 22.5,
      gpuMemoryUtilization: 0.8,
      numReplicas: 4,
      enforceEager: false,
    });
    const vOn = calculateVramSizing(MODEL_CATALOG["Qwen/Qwen2.5-0.5B-Instruct"], {
      weightPrecision: "bf16",
      kvPrecision: "fp16",
      seqLen: 2048,
      concurrentSeqs: 8,
      gpuVramGib: 22.5,
      gpuMemoryUtilization: 0.8,
      numReplicas: 4,
      enforceEager: true,
    });
    expect(tsOff.events[0].pdu?.after).toMatchObject({ overheadGib: vOff.overheadGib, totalVramGib: vOff.totalVramGib });
    expect(tsOn.events[0].pdu?.after).toMatchObject({ overheadGib: vOn.overheadGib, totalVramGib: vOn.totalVramGib });

    const prio = buildM2TraceSession("m2-priority-preemption");
    expect(materializeGraphStateAtStep(base.nodes, base.edges, prio.events, 0).nodes).toHaveLength(4);
    expect(materializeGraphStateAtStep(base.nodes, base.edges, prio.events, 1).nodes).toHaveLength(6);
  });

  it("M3 traces match Config A/C parity and Chained SHA-256 Prefix Hash drops 100% -> 0% on timestamp", () => {
    expect(M3_SCENARIOS).toHaveLength(5);

    const cfgA = buildM3TraceSession("m3-config-a-recompute");
    const paVec = simulatePagedAttention({ totalBlocks: 16, activeSeqs: 20, sharedPrefixBlocks: 8, uniqueBlocksPerSeq: 2, enableApc: false });
    const econA = computeUnitEconomics({ gpuHourlyUsd: 0.85, peakTps: 225, utilizationPct: 50, apiPricePer1M: 0.6 });
    expect(cfgA.events[1].pdu?.after).toMatchObject({ preemptions: paVec.preemptions });
    expect(cfgA.events[2].pdu?.after).toMatchObject({ breakEvenPct: econA.breakEvenPct });

    const cfgC = buildM3TraceSession("m3-config-c-awq");
    const kvC = computeKvPool({ vramGib: 22.5, gpuUtil: 0.92, weightsGib: 5.22, overheadGib: 1.66, kvBytesPerToken: 57344 });
    const econC = computeUnitEconomics({ gpuHourlyUsd: 0.85, peakTps: 1450, utilizationPct: 50, apiPricePer1M: 0.6 });
    expect(cfgC.events[0].pdu?.after).toMatchObject({ kvPoolGib: kvC.kvPoolGib });
    expect(cfgC.events[2].pdu?.after).toMatchObject({ costPer1M: econC.costPer1M, breakEvenPct: econC.breakEvenPct });

    const cleanHash = computePrefixHashChain(false);
    expect(cleanHash.hitRatePct).toBe(100);
    expect(cleanHash.blocks.every((b) => b.hit)).toBe(true);

    const dirtyHash = computePrefixHashChain(true);
    expect(dirtyHash.hitRatePct).toBe(0);
    expect(dirtyHash.blocks.every((b) => !b.hit)).toBe(true);

    const hashSess = buildM3TraceSession("m3-prefix-hash-chain", { injectTimestamp: true });
    expect(hashSess.prefixHashChain).toHaveLength(3);
    expect(hashSess.events[2].pdu?.after).toMatchObject({ prefixHitRatePct: 0 });
  });

  it("M5 INC-2026-1111 matches Burn Rate 14.4x, KEDA desired=3, spawns vllm-primary-2/3 + PVC on Step 3, and resets to 5", () => {
    expect(M5_SCENARIOS).toHaveLength(6);
    const base = MODULE_TOPOLOGIES.m5;

    const br = buildM5TraceSession("m5-burn-rate");
    expect(computeBurnRate(1.44, 99.9)).toBe(14.4);
    expect(br.events[0].pdu?.after).toMatchObject({ burnRate: "14.4x" });

    const inc = buildM5TraceSession("m5-inc-2026-1111");
    const keda = calculateKedaDesiredReplicas({ currentReplicas: 1, waitingQueue: 18, kvCacheUsage: 0.94 });
    expect(inc.events[3].pdu?.after).toMatchObject({ desiredReplicas: keda.desired });

    const step0 = materializeGraphStateAtStep(base.nodes, base.edges, inc.events, 0);
    expect(step0.nodes).toHaveLength(5);

    const step3 = materializeGraphStateAtStep(base.nodes, base.edges, inc.events, 3);
    expect(step3.nodes).toHaveLength(8);
    expect(step3.nodes.map((n) => n.id)).toEqual(
      expect.arrayContaining(["hf-model-cache-pvc", "vllm-primary-2", "vllm-primary-3"]),
    );

    const reset0 = materializeGraphStateAtStep(base.nodes, base.edges, inc.events, 0);
    expect(reset0.nodes).toHaveLength(5);
  });

  it("enforces 100% topology edge match, existing codeRef.file paths, Pure Binary GiB copy, and Wave 10 trace scenarios across M0–M7", () => {
    const projectRoot = path.resolve(import.meta.dirname, "../..");
    const modules = ["m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7"] as const;

    for (const ch of modules) {
      const topo = MODULE_TOPOLOGIES[ch];
      const baseEdges = new Set<string>();
      for (const e of topo.edges) {
        baseEdges.add(`${e.source}->${e.target}`);
        baseEdges.add(`${e.target}->${e.source}`);
      }

      for (const sc of getChapterScenarios(ch)) {
        const sess = buildChapterTraceSession(ch, sc.id);
        expect(sess).not.toBeNull();
        const dynamicEdges = new Set<string>(baseEdges);
        for (const ev of sess!.events) {
          for (const se of ev.graphPatch?.spawnEdges ?? []) {
            dynamicEdges.add(`${se.source}->${se.target}`);
            dynamicEdges.add(`${se.target}->${se.source}`);
          }
          expect(
            dynamicEdges.has(`${ev.fromNode}->${ev.toNode}`),
            `${ch}/${sc.id} step ${ev.step} missing edge ${ev.fromNode}->${ev.toNode}`,
          ).toBe(true);

          if (ev.codeRef?.file) {
            const resolved = path.resolve(projectRoot, ev.codeRef.file);
            expect(
              fs.existsSync(resolved),
              `${ch}/${sc.id} step ${ev.step} broken codeRef.file: ${ev.codeRef.file}`,
            ).toBe(true);
          }
        }
      }
    }

    // Pure Binary GiB Guard
    expect(JSON.stringify(MODULE_TOPOLOGIES)).not.toContain("L4 24GB");
    expect(getSectionPresetSuggestion("m2", "time-slicing")?.description).not.toContain("6GB");
    expect(getSectionPresetSuggestion("m2", "awq")?.description).not.toContain("24GB");

    // Wave 10 new/updated trace scenarios
    const m4Obf = buildM4TraceSession("m4-post-call-obfuscated");
    expect(m4Obf.events).toHaveLength(3);
    expect(m4Obf.events[2].pdu?.after).toMatchObject({ redactions: 1 });

    const m5Hw = buildM5TraceSession("m5-dcgm-hw-faults");
    expect(m5Hw.events).toHaveLength(2);
    expect(m5Hw.events[1].pdu?.after).toMatchObject({ firingCount: 3 });

    const m3A = buildM3TraceSession("m3-config-a-recompute");
    expect(m3A.events[0].pdu?.after).toMatchObject({ c1ItlMs: 55.5, c1SlaPass: false });

    const m3C = buildM3TraceSession("m3-config-c-awq");
    expect(m3C.events[2].pdu?.after).toMatchObject({ ha2xL4BreakEvenPct: 54.3 });
  });
});
