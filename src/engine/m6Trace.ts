import { calculateKedaDesiredReplicas, evaluatePrometheusAlerts } from "./m5Observability";
import { simulateSiamShield } from "./m6Siamshield";
import type { SimulationSession, TraceScenarioMeta } from "./traceSchema";

export const M6_SCENARIOS: TraceScenarioMeta[] = [
  {
    id: "m6-perfect-storm",
    chapterId: "m6",
    label: "1. Perfect Storm (Concurrent + KEDA 1→3)",
    description:
      "tier-realtime + tier-batch วิ่งพร้อมกัน, PDPA Masking, Batch 429 Shed, Primary Blackhole Failover และ KEDA งอกพอด 1→3",
  },
  {
    id: "m6-normal-two-tier",
    chapterId: "m6",
    label: "2. Normal Two-Tier Baseline",
    description: "ทราฟฟิกปกติทั้ง Realtime & Batch บน 1 Pod (KV 34%, 0 Alerts, 0 Batch Shed)",
  },
];

export function buildM6TraceSession(scenarioId: string): SimulationSession {
  if (scenarioId === "m6-normal-two-tier") {
    const sim = simulateSiamShield({
      batchFlood: false,
      piiAttack: false,
      primaryBlackhole: false,
      kvSurge: false,
    });
    const alerts = evaluatePrometheusAlerts({
      kvCacheUsage: 0.34,
      preemptionsTotal: 0,
      ttftP95Ms: sim.realtimeTtftMs,
    });
    return {
      sessionId: "m6-normal-two-tier",
      chapterId: "m6",
      scenarioId,
      scenarioTitle: "Normal Two-Tier Operation (1 Replica)",
      scenarioSubtitle: "tier-realtime (Critical) และ tier-batch (Sheddable) ใช้งานร่วมกันบน L4",
      events: [
        {
          step: 0,
          tMs: 0,
          plane: "data",
          packetId: "pkt-rt-01",
          label: `Realtime (${sim.realtimeTtftMs}ms)`,
          fromNode: "rt",
          toNode: "gw",
          status: "ok",
          pdu: {
            protocol: "SiamShield Gateway",
            before: { tier: "tier-realtime", priority: 100 },
            after: { maskedPrompt: sim.maskedPrompt, piiLeaks: sim.piiLeaks },
            changedKeys: ["maskedPrompt"],
          },
          graphPatch: {
            nodeMetrics: {
              rt: { health: "healthy", latencyMs: sim.realtimeTtftMs, badgeText: "PRIO +100" },
              gw: { health: "healthy", latencyMs: 3, badgeText: "0 LEAKS" },
            },
          },
          codeRef: {
            file: "../handbook/labs/m6-capstone-siamshield/src/siamshield_simulator.py",
          },
          narrationTh: `tier-realtime ส่งคำขอผ่าน SiamShield Gateway (0 PII leaks) มุ่งหน้า vLLM Pool`,
        },
        {
          step: 1,
          tMs: 20,
          plane: "data",
          packetId: "pkt-bt-01",
          label: `Batch (0/${sim.batchAccepted} Shed)`,
          fromNode: "bt",
          toNode: "gw",
          status: "ok",
          pdu: {
            protocol: "Batch Tier",
            before: { tier: "tier-batch", batchReqs: sim.batchAccepted },
            after: { batchShed429: sim.batchShed429, eppShedBatch: sim.eppShedBatch },
            changedKeys: ["batchShed429"],
          },
          graphPatch: {
            nodeMetrics: {
              bt: { health: "healthy", badgeText: "0 SHED" },
            },
          },
          codeRef: {
            file: "../handbook/labs/m6-capstone-siamshield/k8s/siamshield-platform.yaml",
          },
          narrationTh: `tier-batch ส่ง ${sim.batchAccepted} คำขอ ผ่านทั้งหมด (0 429 shed) เพราะ KV-Cache ยังต่ำกว่า 85%`,
        },
        {
          step: 2,
          tMs: 410,
          plane: "data",
          packetId: "pkt-rt-01",
          label: "200 OK · 1 Pod",
          fromNode: "gw",
          toNode: "pool",
          status: "ok",
          pdu: {
            protocol: "vLLM V1 AWQ",
            before: { routedBackend: sim.routedBackend, desiredReplicas: sim.desiredReplicas },
            after: {
              realtimeTtftMs: sim.realtimeTtftMs,
              realtimeItlMs: sim.realtimeItlMs,
              realtimeSloPass: sim.realtimeSloPass,
              alerts: alerts.length,
            },
            changedKeys: ["realtimeTtftMs", "realtimeSloPass"],
          },
          graphPatch: {
            nodeMetrics: {
              pool: { kvPct: 34, queueDepth: 2, health: "healthy", latencyMs: sim.realtimeTtftMs, badgeText: "1 POD" },
            },
          },
          codeRef: {
            file: "../handbook/labs/m6-capstone-siamshield/src/siamshield_simulator.py",
          },
          narrationTh: `vLLM Pool (1 Pod, KV 34%) ตอบกลับ Realtime TTFT ${sim.realtimeTtftMs}ms (<800ms), ITL ${sim.realtimeItlMs}ms (<30ms) — 0 Prometheus Alerts`,
        },
      ],
    };
  }

  // Default: Perfect Storm (Concurrent Realtime + Batch + PDPA + Blackhole Failover + KEDA 1->3)
  const sim = simulateSiamShield({
    batchFlood: true,
    piiAttack: true,
    primaryBlackhole: true,
    kvSurge: true,
  });
  const keda = calculateKedaDesiredReplicas({
    currentReplicas: 1,
    waitingQueue: 18,
    kvCacheUsage: 0.91,
  });
  const alerts = evaluatePrometheusAlerts({
    kvCacheUsage: 0.91,
    preemptionsTotal: 4,
    ttftP95Ms: 1450,
  });

  return {
    sessionId: "m6-perfect-storm",
    chapterId: "m6",
    scenarioId: "m6-perfect-storm",
    scenarioTitle: "SiamShield Perfect Storm — Concurrent Tiers + KEDA Scale 1 → 3",
    scenarioSubtitle:
      "Batch Flood + PDPA PII Attack + Primary Blackhole + KV Surge 91% พร้อมกัน",
    modeNote:
      "SPEC Guardrail #10: Failover จริง ~3.0–3.5s, KEDA Pod Boot บน Cloud L4 PVC ~35–75s (Mock <10s)",
    events: [
      {
        step: 0,
        tMs: 0,
        plane: "security",
        packetId: "pkt-storm-rt",
        label: "PDPA Masking (0 Leaks)",
        fromNode: "rt",
        toNode: "gw",
        status: "ok",
        pdu: {
          protocol: "SiamShield Pre-Call PDPA",
          before: {
            tier: "tier-realtime",
            rawPrompt: "urgent fraud check customer 1-1007-01234-56-1 tel 081-234-5678",
          },
          after: {
            maskedPrompt: sim.maskedPrompt,
            piiRedactions: sim.piiRedactions,
            piiLeaks: sim.piiLeaks,
          },
          changedKeys: ["maskedPrompt", "piiLeaks"],
          summary: `Masked ${sim.piiRedactions} PII tokens -> 0 Leaks`,
        },
        graphPatch: {
          nodeMetrics: {
            rt: { health: "healthy", latencyMs: sim.realtimeTtftMs, badgeText: "CRITICAL" },
            bt: { health: "degraded", badgeText: "FLOOD 15" },
            gw: { health: "healthy", latencyMs: 3, badgeText: "0 PII LEAKS" },
            pool: { kvPct: 91, queueDepth: 18, health: "critical", badgeText: "KV 91%" },
          },
        },
        codeRef: {
          file: "../handbook/labs/m6-capstone-siamshield/src/siamshield_simulator.py",
          symbol: "simulate_siamshield",
        },
        narrationTh: `tier-realtime ส่งคำขอพร้อม PDPA Attack → Gateway Mask เป็น <THAI_ID_REDACTED> และ <THAI_PHONE_REDACTED> (${sim.piiLeaks} Leaks)`,
      },
      {
        step: 1,
        tMs: 12,
        plane: "data",
        packetId: "pkt-storm-bt",
        label: `Batch Shed ${sim.batchShed429}/${sim.batchAccepted + sim.batchShed429}`,
        fromNode: "bt",
        toNode: "gw",
        status: "shed_429",
        pdu: {
          protocol: "GAIE EPP Sheddable Gate",
          before: {
            tier: "tier-batch",
            incomingReqs: sim.batchAccepted + sim.batchShed429,
            kvCacheUsage: 0.91,
          },
          after: {
            batchAccepted: sim.batchAccepted,
            batchShed429: sim.batchShed429,
            eppShedBatch: sim.eppShedBatch,
            httpStatus: 429,
          },
          changedKeys: ["batchShed429", "eppShedBatch", "httpStatus"],
          summary: "KV 91% >= 85% -> Shed 5/15 batch requests with HTTP 429",
        },
        graphPatch: {
          nodeMetrics: {
            bt: { health: "critical", badgeText: "5/15 SHED" },
            gw: { health: "degraded", badgeText: "SHED 429" },
          },
        },
        codeRef: {
          file: "../handbook/labs/m6-capstone-siamshield/k8s/siamshield-platform.yaml",
          symbol: "InferenceObjective",
        },
        narrationTh: `tier-batch ถล่มเข้ามา 15 คำขอพร้อมกัน ขณะ KV-Cache พุ่ง 91% (≥85%) → EPP ตัดทราฟฟิก Batch ออก ${sim.batchShed429}/${sim.batchAccepted + sim.batchShed429} ด้วย HTTP 429 เพื่อปกป้อง Realtime`,
      },
      {
        step: 2,
        tMs: 3020,
        plane: "data",
        packetId: "pkt-storm-rt",
        label: `Failover (${sim.realtimeTtftMs}ms)`,
        fromNode: "gw",
        toNode: "pool",
        status: "failover",
        pdu: {
          protocol: "LiteLLM Failover (retries=0)",
          before: { primaryBlackhole: true, streamTimeoutMs: 3000 },
          after: {
            routedBackend: sim.routedBackend,
            failoverTriggered: sim.failoverTriggered,
            transientFailoverTtftMs: "3100–3600 ms",
            steadyStateTtftMs: sim.steadyStateTtftMs,
            realtimeTtftMs: sim.realtimeTtftMs,
            realtimeItlMs: sim.realtimeItlMs,
            tStep2048Ms: "260–380 ms",
            realtimeSloPass: sim.realtimeSloPass,
          },
          changedKeys: ["routedBackend", "failoverTriggered", "realtimeTtftMs"],
          summary: `Failover to ${sim.routedBackend}; Transient ~3.1–3.6s -> Steady-State ${sim.steadyStateTtftMs.toFixed(1)}ms (<800ms PASS)`,
        },
        graphPatch: {
          nodeMetrics: {
            gw: { health: "healthy", badgeText: "FAILOVER OK" },
            pool: { kvPct: 91, queueDepth: 18, health: "critical", latencyMs: sim.realtimeTtftMs, badgeText: "FALLBACK" },
          },
        },
        codeRef: {
          file: "../handbook/labs/m6-capstone-siamshield/src/siamshield_simulator.py",
          symbol: "simulate_failover",
        },
        narrationTh: `Primary Blackhole → Gateway สลับไป ${sim.routedBackend} (Transient failover ~3.1–3.6s ตาม stream_timeout 3.0s; หลังสลับแล้ว Steady-State TTFT ${sim.steadyStateTtftMs.toFixed(1)}ms, ITL ${sim.realtimeItlMs}ms ผ่าน SLA!)`,
      },
      {
        step: 3,
        tMs: 5000,
        plane: "telemetry",
        packetId: "pkt-keda-eval",
        label: `KEDA Dual-Trigger (${keda.desired} pods)`,
        fromNode: "pool",
        toNode: "gw",
        status: "error",
        pdu: {
          protocol: "vLLM V1 /metrics → KEDA",
          before: { currentReplicas: 1, waitingQueue: 18, kvCacheUsage: 0.91 },
          after: {
            t1_queue: keda.t1,
            t2_kv: keda.t2,
            desiredReplicas: keda.desired,
            firedAlerts: alerts,
          },
          changedKeys: ["desiredReplicas", "firedAlerts"],
          summary: `Dual-Trigger max(t1=${keda.t1}, t2=${keda.t2}, cap=3) = ${keda.desired} replicas`,
        },
        graphPatch: {
          nodeMetrics: {
            pool: { kvPct: 91, queueDepth: 18, health: "critical", badgeText: `ALERTS: ${alerts.length}` },
          },
        },
        codeRef: {
          file: "../handbook/labs/m5-observability-sre/keda-vllm-scaledobject.yaml",
          symbol: "triggers",
        },
        narrationTh: `Prometheus V1 metrics ยิง Alert ${alerts.length} ตัว และ KEDA Dual-Trigger คำนวณ t1=${keda.t1} (Queue>5), t2=${keda.t2} (KV>0.80) → สั่ง Scale Out เป็น ${keda.desired} pods`,
      },
      {
        step: 4,
        tMs: 12000,
        plane: "control",
        packetId: "pkt-keda-scale",
        label: "KEDA Spawn 1 → 3 Pods",
        fromNode: "gw",
        toNode: "pool",
        status: "scaling",
        pdu: {
          protocol: "Kubernetes HPA / KEDA",
          before: { replicas: 1, perPodKvPct: 91, perPodQueue: 18 },
          after: {
            replicas: keda.desired,
            spawnedPods: ["pool-2", "pool-3"],
            hfHomePvc: "/cache/huggingface",
            perPodKvPct: 34,
          },
          changedKeys: ["replicas", "spawnedPods", "perPodKvPct"],
          summary: "Spawned pool-2 & pool-3 from shared HF_HOME PVC (Mock <10s; Prod 35-75s)",
        },
        graphPatch: {
          spawnNodes: [
            {
              id: "pool-2",
              x: 405,
              y: -65,
              data: {
                label: "vLLM Pod #2 (KEDA)",
                port: ":8000",
                role: "Scaled Replica · HF_HOME PVC",
                guardrail: "Booted from shared PVC (Mock <10s / Prod 35-75s)",
                tone: "cyan",
                metrics: { kvPct: 34, queueDepth: 4, health: "scaling", badgeText: "KEDA NEW" },
              },
            },
            {
              id: "pool-3",
              x: 405,
              y: 175,
              data: {
                label: "vLLM Pod #3 (KEDA)",
                port: ":8000",
                role: "Scaled Replica · HF_HOME PVC",
                guardrail: "Booted from shared PVC (Mock <10s / Prod 35-75s)",
                tone: "cyan",
                metrics: { kvPct: 34, queueDepth: 4, health: "scaling", badgeText: "KEDA NEW" },
              },
            },
          ],
          spawnEdges: [
            { id: "m6-scale-2", source: "gw", target: "pool-2", type: "packet" },
            { id: "m6-scale-3", source: "gw", target: "pool-3", type: "packet" },
          ],
          nodeMetrics: {
            pool: { kvPct: 36, queueDepth: 4, health: "healthy", badgeText: "3 PODS" },
          },
        },
        codeRef: {
          file: "../handbook/labs/m5-observability-sre/keda-vllm-scaledobject.yaml",
          symbol: "maxReplicaCount",
        },
        narrationTh:
          "KEDA งอกพอด pool-2 และ pool-3 จาก Shared HF_HOME=/cache/huggingface PVC (1 → 3 Replicas) กระจายโหลดจน KV-Cache ลดจาก 91% เหลือ ~34%",
      },
      {
        step: 5,
        tMs: 15000,
        plane: "data",
        packetId: "pkt-storm-ok",
        label: "SLO Restored (3 Pods)",
        fromNode: "gw",
        toNode: "pool-2",
        status: "ok",
        pdu: {
          protocol: "SiamShield Steady State",
          before: { piiLeaks: 0, batchShed429: sim.batchShed429, desiredReplicas: keda.desired },
          after: {
            realtimeTtftMs: sim.realtimeTtftMs,
            realtimeItlMs: sim.realtimeItlMs,
            realtimeSloPass: sim.realtimeSloPass,
            activePods: 3,
          },
          changedKeys: ["activePods", "realtimeSloPass"],
        },
        graphPatch: {
          nodeMetrics: {
            "pool-2": { kvPct: 32, queueDepth: 2, health: "healthy", latencyMs: 390, badgeText: "200 SSE" },
            "pool-3": { kvPct: 31, queueDepth: 2, health: "healthy", latencyMs: 405, badgeText: "READY" },
          },
        },
        codeRef: {
          file: "../handbook/labs/m6-capstone-siamshield/src/siamshield_simulator.py",
        },
        narrationTh:
          "ระบบเข้าสู่เสถียรภาพบน 3 Replicas: 0 PII Leaks, Batch ส่วนเกินถูก Shed ด้วย 429 และ Realtime ผ่าน SLA (<800ms TTFT, <30ms ITL)",
      },
    ],
  };
}
