import {
  INC_2026_1111_TIMELINE,
  calculateKedaDesiredReplicas,
  computeBurnRate,
  evaluatePrometheusAlerts,
} from "./m5Observability";
import type { SimulationSession, TraceSandboxConfig, TraceScenarioMeta } from "./traceSchema";

const GUARDRAIL_10_M5 =
  "SPEC Guardrail #10: ตัวเลข Mock KEDA scale-out (<10s) ใช้จำลอง Control Loop เท่านั้น — Production L4 PVC ใช้เวลาบูต ~35-75s";

export const M5_SCENARIOS: TraceScenarioMeta[] = [
  {
    id: "m5-inc-2026-1111",
    chapterId: "m5",
    label: "1. INC-2026-1111 (KEDA งอก vllm-primary-2/3 + PVC)",
    description: "Timestamp bug → KV 94% + Queue 18 → KEDA งอก vllm-primary-2 & vllm-primary-3 โหลดแคชจาก hf-model-cache-pvc",
  },
  {
    id: "m5-3layer-scrape",
    chapterId: "m5",
    label: "2. 3-Layer Scrape (vLLM + DCGM → Prom → Grafana)",
    description: "เก็บ Metric ระดับ V1 (:8000) + DCGM (:9400) → Prometheus (:9090 clamp_min) → Grafana (:3000 RB-AI-005)",
  },
  {
    id: "m5-dcgm-trap",
    chapterId: "m5",
    label: "3. DCGM GPU_UTIL Trap vs SM_ACTIVE / DRAM_ACTIVE",
    description: "GPU_UTIL 98% หลอกตา: Decode (Batch=1) SM_ACTIVE 0.18 vs Prefill (Chunk 2048) SM_ACTIVE 0.86",
  },
  {
    id: "m5-burn-rate",
    chapterId: "m5",
    label: "4. Multi-Window Burn Rate (5m AND 1h @ 14.4×)",
    description: "Error Rate 1.44% บน SLO 99.9% = Burn Rate 14.4× (เผางบ 2% ใน 1 ชม.) พร้อม 5m AND 1h ลด False Alert",
  },
  {
    id: "m5-keda-avg-vs-value",
    chapterId: "m5",
    label: "5. KEDA AverageValue vs Value Bug (N >= 2)",
    description: "ใช้ metricType: Value ตอน N>=2 ทำให้ KEDA เห็นผลรวมแล้ว Scale เกิน — ต้องใช้ AverageValue + Dual-Trigger",
  },
  {
    id: "m5-dcgm-hw-faults",
    chapterId: "m5",
    label: "6. DCGM HW Faults (XID / ECC DBE / Clock Throttle)",
    description: "ตรวจจับความผิดปกติระดับฮาร์ดแวร์ด้วย DCGM_FI_DEV_XID_ERRORS, ECC_DBE_VOL_TOTAL และ CLOCK_THROTTLE_REASONS",
  },
];

export function buildM5TraceSession(
  scenarioId: string,
  sandbox?: TraceSandboxConfig,
): SimulationSession {
  const waitingQueue = sandbox?.waitingQueue ?? 18;
  const kvUsagePct = sandbox?.kvUsagePct ?? 94;

  switch (scenarioId) {
    case "m5-3layer-scrape": {
      return {
        sessionId: "m5-3layer-scrape",
        chapterId: "m5",
        scenarioId,
        scenarioTitle: "3-Layer Scrape: vLLM V1 + DCGM → Prometheus → Grafana",
        scenarioSubtitle: "ใช้ Canonical V1 Metric Names + clamp_min(..., 1e-9) + ITL Fallback PromQL",
        modeNote: GUARDRAIL_10_M5,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "telemetry",
            packetId: "pkt-m5-3l-01",
            label: "vLLM V1 /metrics → Prometheus",
            fromNode: "vllm",
            toNode: "prom",
            status: "ok",
            pdu: {
              protocol: "OpenMetrics :8000/metrics",
              before: { deprecatedV0: "vllm:gpu_cache_usage_perc (BANNED)" },
              after: {
                kvMetric: "vllm:kv_cache_usage_perc",
                prefixMetric: "vllm:prefix_cache_hits_total",
                preemptMetric: "vllm:num_preemptions_total",
              },
              changedKeys: ["kvMetric", "prefixMetric", "preemptMetric"],
            },
            graphPatch: {
              nodeMetrics: {
                vllm: { kvPct: 42, queueDepth: 3, health: "healthy", badgeText: "V1 METRICS" },
                prom: { health: "healthy", badgeText: "SCRAPE 15s" },
              },
            },
            codeRef: {
              file: "../handbook/SPEC_AND_STYLE_GUIDE.md",
              symbol: "guardrail-2",
            },
            narrationTh: "Layer 1 (App): Prometheus ดึง vLLM V1 canonical metrics (kv_cache_usage_perc, prefix_cache_hits_total, num_preemptions_total) ทุก 15s",
          },
          {
            step: 1,
            tMs: 15,
            plane: "telemetry",
            packetId: "pkt-m5-3l-02",
            label: "DCGM :9400 → Prometheus",
            fromNode: "dcgm",
            toNode: "prom",
            status: "ok",
            pdu: {
              protocol: "DCGM Exporter :9400/metrics",
              before: { naiveMetric: "DCGM_FI_DEV_GPU_UTIL" },
              after: {
                smActive: "DCGM_FI_PROF_SM_ACTIVE",
                dramActive: "DCGM_FI_PROF_DRAM_ACTIVE",
                promqlSafeDiv: "clamp_min(..., 1e-9)",
              },
              changedKeys: ["smActive", "dramActive", "promqlSafeDiv"],
            },
            graphPatch: {
              nodeMetrics: {
                dcgm: { health: "healthy", badgeText: "SM + DRAM PROF" },
                prom: { health: "healthy", badgeText: "CLAMP_MIN SAFE" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/05-observability-autoscaling-sre.md",
              symbol: "dcgm-exporter",
            },
            narrationTh: "Layer 2 (Hardware): DCGM ส่ง SM_ACTIVE & DRAM_ACTIVE เข้า Prometheus พร้อม PromQL clamp_min(..., 1e-9) ป้องกัน division-by-zero",
          },
          {
            step: 2,
            tMs: 30,
            plane: "telemetry",
            packetId: "pkt-m5-3l-03",
            label: "Prometheus → Grafana + RB-AI-005",
            fromNode: "prom",
            toNode: "graf",
            status: "ok",
            pdu: {
              protocol: "Grafana Dashboard + Runbook",
              before: { itlPrimary: "vllm:time_per_output_token_seconds" },
              after: {
                itlFallback: "histogram_quantile(0.95, rate(vllm:inter_token_latency_seconds_bucket[5m]))",
                runbookLink: "RB-AI-005",
              },
              changedKeys: ["itlFallback", "runbookLink"],
            },
            graphPatch: {
              nodeMetrics: {
                graf: { health: "healthy", badgeText: "RB-AI-005 LINKED" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/05-observability-autoscaling-sre.md",
              symbol: "RB-AI-005",
            },
            narrationTh: "Layer 3 (Visual & Runbook): Grafana แสดง TTFT/ITL (รองรับ fallback PromQL) และลิงก์ Alert ตรงไปยัง Runbook RB-AI-005",
          },
        ],
      };
    }

    case "m5-dcgm-trap": {
      return {
        sessionId: "m5-dcgm-trap",
        chapterId: "m5",
        scenarioId,
        scenarioTitle: "DCGM GPU_UTIL Trap vs SM_ACTIVE / DRAM_ACTIVE",
        scenarioSubtitle: "เหตุใด GPU_UTIL 98% จึงไม่ได้แปลว่า Compute เต็ม (Memory-Bandwidth Bound)",
        modeNote: GUARDRAIL_10_M5,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "telemetry",
            packetId: "pkt-m5-dcgm-01",
            label: "Decode (Batch=1): GPU_UTIL 98% Trap!",
            fromNode: "dcgm",
            toNode: "prom",
            status: "failover",
            pdu: {
              protocol: "DCGM Profiling (Decode Phase)",
              before: { GPU_UTIL: "98% (Misleading!)" },
              after: { SM_ACTIVE: 0.18, DRAM_ACTIVE: 0.91, bottleneck: "Memory Bandwidth Bound" },
              changedKeys: ["SM_ACTIVE", "DRAM_ACTIVE", "bottleneck"],
            },
            graphPatch: {
              nodeMetrics: {
                dcgm: { health: "degraded", badgeText: "SM 0.18 · DRAM 0.91" },
                prom: { health: "degraded", badgeText: "BW-BOUND" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/05-observability-autoscaling-sre.md",
              symbol: "gpu_util_trap",
            },
            narrationTh: "Decode (Batch=1): GPU_UTIL โชว์ 98% หลอกตา แต่ SM_ACTIVE จริงแค่ 0.18 เพราะคอขวดอยู่ที่ DRAM_ACTIVE 0.91 (รออ่าน KV-Cache)",
          },
          {
            step: 1,
            tMs: 25,
            plane: "telemetry",
            packetId: "pkt-m5-dcgm-02",
            label: "Prefill (Chunk 2048): SM_ACTIVE 0.86",
            fromNode: "prom",
            toNode: "graf",
            status: "ok",
            pdu: {
              protocol: "DCGM Profiling (Prefill Phase)",
              before: { GPU_UTIL: "99%" },
              after: { SM_ACTIVE: 0.86, DRAM_ACTIVE: 0.42, bottleneck: "Compute Bound (Healthy)" },
              changedKeys: ["SM_ACTIVE", "DRAM_ACTIVE", "bottleneck"],
            },
            graphPatch: {
              nodeMetrics: {
                dcgm: { health: "healthy", badgeText: "SM 0.86 · DRAM 0.42" },
                graf: { health: "healthy", badgeText: "COMPUTE-BOUND" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/05-observability-autoscaling-sre.md",
              symbol: "sm_active",
            },
            narrationTh: "Prefill (Chunk 2048) หรือ Continuous Batching: SM_ACTIVE พุ่งเป็น 0.86 (Tensor Core ทำงานคุ้มค่า) และ DRAM_ACTIVE ลดเหลือ 0.42",
          },
        ],
      };
    }

    case "m5-burn-rate": {
      const burn = computeBurnRate(1.44, 99.9);
      return {
        sessionId: "m5-burn-rate",
        chapterId: "m5",
        scenarioId,
        scenarioTitle: "Multi-Window Burn Rate (5m AND 1h @ 14.4×)",
        scenarioSubtitle: "SLO 99.9% (Error Budget 0.1%) — Burn Rate 14.4× เผา 2% ของงบรายเดือนใน 1 ชม.",
        modeNote: GUARDRAIL_10_M5,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "telemetry",
            packetId: "pkt-m5-br-01",
            label: `Error Rate 1.44% → ${burn}× Burn`,
            fromNode: "vllm",
            toNode: "prom",
            status: "error",
            pdu: {
              protocol: "Prometheus Recording Rule",
              before: { sloPct: 99.9, errorBudgetPct: 0.1, errorRatePct: 1.44 },
              after: { burnRate: `${burn}x`, monthlyBudgetBurnedIn1h: "2.0%" },
              changedKeys: ["burnRate", "monthlyBudgetBurnedIn1h"],
            },
            graphPatch: {
              nodeMetrics: {
                prom: { health: "critical", badgeText: `BURN ${burn}x` },
              },
            },
            codeRef: {
              file: "../handbook/chapters/05-observability-autoscaling-sre.md",
              symbol: "computeBurnRate",
            },
            narrationTh: `เมื่อ Error/SLO Violation อยู่ที่ 1.44% บน SLO 99.9% → Burn Rate = ${burn}× (เผางบ 2% ของทั้งเดือนภายใน 1 ชั่วโมง)`,
          },
          {
            step: 1,
            tMs: 25,
            plane: "control",
            packetId: "pkt-m5-br-02",
            label: "5m AND 1h Dual-Window Gate",
            fromNode: "prom",
            toNode: "graf",
            status: "failover",
            pdu: {
              protocol: "Alertmanager Multi-Window",
              before: { rule: "burn_rate_5m > 14.4 AND burn_rate_1h > 14.4" },
              after: { pageOnCall: true, falsePositiveSuppressed: true, runbook: "RB-AI-005" },
              changedKeys: ["pageOnCall", "falsePositiveSuppressed"],
            },
            graphPatch: {
              nodeMetrics: {
                graf: { health: "critical", badgeText: "PAGE: 5m & 1h" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/05-observability-autoscaling-sre.md",
              symbol: "multi-window-burn-rate",
            },
            narrationTh: "ต้องผ่านทั้งหน้าต่าง 5m AND 1h >= 14.4× พร้อมกันจึงจะ Page On-Call (ลด Alert Fatigue จาก Spike สั้นๆ)",
          },
        ],
      };
    }

    case "m5-keda-avg-vs-value": {
      const keda = calculateKedaDesiredReplicas({
        currentReplicas: 2,
        waitingQueue,
        kvCacheUsage: kvUsagePct / 100,
      });
      return {
        sessionId: "m5-keda-avg-vs-value",
        chapterId: "m5",
        scenarioId,
        scenarioTitle: "KEDA AverageValue vs Value Bug (เมื่อ N >= 2)",
        scenarioSubtitle: "ใช้ metricType: Value กับ Prometheus sum() ทำให้ KEDA คูณผิดเมื่อมี >= 2 Replicas",
        modeNote: GUARDRAIL_10_M5,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m5-keda-01",
            label: "Value Bug @ N=2 Replicas",
            fromNode: "prom",
            toNode: "keda",
            status: "error",
            pdu: {
              protocol: "KEDA ScaledObject (metricType: Value)",
              before: { currentReplicas: 2, clusterSumQueue: waitingQueue, threshold: 5 },
              after: { buggyDesired: Math.ceil(waitingQueue / 5), oscillationRisk: "High Flapping" },
              changedKeys: ["buggyDesired", "oscillationRisk"],
            },
            graphPatch: {
              nodeMetrics: {
                keda: { health: "degraded", badgeText: "VALUE BUG @ N>=2" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/05-observability-autoscaling-sre.md",
              symbol: "keda-average-value",
            },
            narrationTh: `Bug ตอน N>=2: ถ้า PromQL ส่ง sum() แต่ใช้ metricType: Value (หรือ query avg แต่ตั้ง threshold ผิด) จะทำให้ KEDA คำนวณ replica เพี้ยนและเกิด scale flapping`,
          },
          {
            step: 1,
            tMs: 30,
            plane: "control",
            packetId: "pkt-m5-keda-02",
            label: `Fix: Dual-Trigger → ${keda.desired} Replicas`,
            fromNode: "keda",
            toNode: "vllm",
            status: "scaling",
            pdu: {
              protocol: "KEDA Dual-Trigger (Queue>5 OR KV>0.80)",
              before: { currentReplicas: 2, waitingQueue, kvCacheUsage: kvUsagePct / 100 },
              after: { t1Queue: keda.t1, t2Kv: keda.t2, desiredReplicas: keda.desired, metricType: "AverageValue" },
              changedKeys: ["t1Queue", "t2Kv", "desiredReplicas"],
            },
            graphPatch: {
              nodeMetrics: {
                keda: { health: "healthy", badgeText: `DESIRED ${keda.desired}` },
                vllm: { queueDepth: waitingQueue, kvPct: kvUsagePct, health: "scaling", badgeText: `SCALE → ${keda.desired}` },
              },
            },
            codeRef: {
              file: "../handbook/labs/m5-observability-sre/chaos/trigger_incident.py",
              symbol: "calculate_keda_desired_replicas",
            },
            narrationTh: `ใช้ AverageValue + Dual-Trigger: t1=ceil(${waitingQueue}/5)=${keda.t1}, t2=ceil(2*${(kvUsagePct / 100).toFixed(2)}/0.80)=${keda.t2} → desired=${keda.desired} Replicas`,
          },
        ],
      };
    }

    case "m5-dcgm-hw-faults": {
      const hwAlerts = evaluatePrometheusAlerts({
        kvCacheUsage: 0.45,
        preemptionsTotal: 0,
        ttftP95Ms: 420,
        xidErrors: 79,
        eccDbeIncrease5m: 1,
        clockThrottleReasons: 4,
      });
      return {
        sessionId: "m5-dcgm-hw-faults",
        chapterId: "m5",
        scenarioId,
        scenarioTitle: "DCGM Hardware Fault Alerts (XID / ECC DBE / Clock Throttle)",
        scenarioSubtitle: "ตรวจจับฮาร์ดแวร์ GPU เสื่อมสภาพก่อนเกิด Silent Corruption หรือ Hang",
        modeNote: GUARDRAIL_10_M5,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "telemetry",
            packetId: "pkt-m5-hw-01",
            label: "DCGM Export: XID / ECC / Throttle",
            fromNode: "dcgm",
            toNode: "prom",
            status: "error",
            pdu: {
              protocol: "NVIDIA DCGM Exporter (:9400/metrics)",
              before: {
                DCGM_FI_DEV_XID_ERRORS: 0,
                DCGM_FI_DEV_ECC_DBE_VOL_TOTAL: 0,
                DCGM_FI_DEV_CLOCK_THROTTLE_REASONS: 0,
              },
              after: {
                DCGM_FI_DEV_XID_ERRORS: 79,
                DCGM_FI_DEV_ECC_DBE_VOL_TOTAL: 1,
                DCGM_FI_DEV_CLOCK_THROTTLE_REASONS: 4,
              },
              changedKeys: [
                "DCGM_FI_DEV_XID_ERRORS",
                "DCGM_FI_DEV_ECC_DBE_VOL_TOTAL",
                "DCGM_FI_DEV_CLOCK_THROTTLE_REASONS",
              ],
            },
            graphPatch: {
              nodeMetrics: {
                dcgm: { health: "critical", badgeText: "XID 79 + DBE" },
                prom: { health: "degraded", badgeText: `${hwAlerts.length} HW ALERTS` },
              },
            },
            codeRef: {
              file: "../handbook/labs/m5-observability-sre/prometheus-alert-rules.yaml",
              symbol: "DCGM_FI_DEV_XID_ERRORS",
            },
            narrationTh:
              "DCGM Exporter รายงาน DCGM_FI_DEV_XID_ERRORS=79, DCGM_FI_DEV_ECC_DBE_VOL_TOTAL=1 และ DCGM_FI_DEV_CLOCK_THROTTLE_REASONS>0 เข้าสู่ Prometheus",
          },
          {
            step: 1,
            tMs: 15,
            plane: "telemetry",
            packetId: "pkt-m5-hw-02",
            label: `Fire ${hwAlerts.length} Hardware Alerts`,
            fromNode: "prom",
            toNode: "graf",
            status: "error",
            pdu: {
              protocol: "Prometheus Alertmanager",
              before: { firingCount: 0 },
              after: {
                firingCount: hwAlerts.length,
                alerts: hwAlerts,
              },
              changedKeys: ["firingCount", "alerts"],
            },
            graphPatch: {
              nodeMetrics: {
                graf: { health: "critical", badgeText: "Cordon Node" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m5-observability-sre/prometheus-alert-rules.yaml",
              symbol: "DCGM_FI_DEV_ECC_DBE_VOL_TOTAL",
            },
            narrationTh: `Prometheus ยิง ${hwAlerts.length} Hardware Alerts พร้อมกัน (XID Critical + ECC DBE Critical + Clock Throttle Warning) → ต้อง Cordon & Drain โหนดทันที`,
          },
        ],
      };
    }

    case "m5-inc-2026-1111":
    default: {
      const keda = calculateKedaDesiredReplicas({
        currentReplicas: 1,
        waitingQueue,
        kvCacheUsage: kvUsagePct / 100,
      });
      const alerts = evaluatePrometheusAlerts({
        kvCacheUsage: kvUsagePct / 100,
        preemptionsTotal: kvUsagePct >= 85 ? 6 : 0,
        ttftP95Ms: waitingQueue > 5 ? 2950 : 420,
      });
      const burn = computeBurnRate(1.44, 99.9);
      const f0 = INC_2026_1111_TIMELINE[0];
      const f1 = INC_2026_1111_TIMELINE[1];
      const f2 = INC_2026_1111_TIMELINE[2];
      const f3 = INC_2026_1111_TIMELINE[3];
      const f4 = INC_2026_1111_TIMELINE[4];
      const f5 = INC_2026_1111_TIMELINE[5];

      return {
        sessionId: "m5-inc-2026-1111",
        chapterId: "m5",
        scenarioId: "m5-inc-2026-1111",
        scenarioTitle: "INC-2026-1111: Timestamp Bug → KEDA งอก vllm-primary-2 & vllm-primary-3",
        scenarioSubtitle: "จำลองเหตุการณ์จริงตั้งแต่ APC Hit ร่วง 0% จนถึง KEDA Scale-Out 3 Pods โหลดแคชจาก hf-model-cache-pvc",
        modeNote: GUARDRAIL_10_M5,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-inc-00",
            label: `${f0.time}: Baseline (APC ${f0.apcHitPct}%)`,
            fromNode: "vllm",
            toNode: "prom",
            status: "ok",
            pdu: {
              protocol: "vLLM V1 /metrics (Healthy)",
              before: { replicas: f0.replicas, waitingQueue: f0.waitingQueue },
              after: { kvCachePct: Math.round(f0.kvCacheUsage * 100), apcHitPct: f0.apcHitPct, ttftP95Ms: f0.ttftP95Ms },
              changedKeys: ["apcHitPct", "ttftP95Ms"],
            },
            graphPatch: {
              nodeMetrics: {
                vllm: { kvPct: 22, queueDepth: 1, health: "healthy", latencyMs: f0.ttftP95Ms, badgeText: "APC 89.4%" },
                prom: { health: "healthy", badgeText: "0 ALERTS" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m5-observability-sre/chaos/trigger_incident.py",
              symbol: "INC_2026_1111",
            },
            narrationTh: `${f0.time} (${f0.label}): ${f0.summary}`,
          },
          {
            step: 1,
            tMs: 5000,
            plane: "telemetry",
            packetId: "pkt-inc-01",
            label: `${f1.time}: APC Hit 0.0% Bug`,
            fromNode: "vllm",
            toNode: "dcgm",
            status: "failover",
            pdu: {
              protocol: "Prefix Cache Regression",
              before: { apcHitPct: 89.4 },
              after: { apcHitPct: f1.apcHitPct, kvCachePct: Math.round(f1.kvCacheUsage * 100), ttftP95Ms: f1.ttftP95Ms },
              changedKeys: ["apcHitPct", "kvCachePct", "ttftP95Ms"],
            },
            graphPatch: {
              nodeMetrics: {
                vllm: { kvPct: 64, queueDepth: f1.waitingQueue, health: "degraded", latencyMs: f1.ttftP95Ms, badgeText: "APC 0.0%!" },
                dcgm: { health: "degraded", badgeText: "SM_ACTIVE SPIKE" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m5-observability-sre/chaos/trigger_incident.py",
              symbol: "timestamp_injection",
            },
            narrationTh: `${f1.time} (${f1.label}): ${f1.summary}`,
          },
          {
            step: 2,
            tMs: 15000,
            plane: "telemetry",
            packetId: "pkt-inc-02",
            label: `${f2.time}: KV ${kvUsagePct}% · ${alerts.length} Alerts`,
            fromNode: "prom",
            toNode: "graf",
            status: "error",
            pdu: {
              protocol: "Prometheus + Alertmanager",
              before: { kvCachePct: 64, waitingQueue: 6 },
              after: {
                kvCachePct: kvUsagePct,
                waitingQueue,
                preemptions: f2.preemptions,
                burnRate: `${burn}x`,
                alertsFired: alerts,
              },
              changedKeys: ["kvCachePct", "waitingQueue", "alertsFired"],
            },
            graphPatch: {
              nodeMetrics: {
                vllm: { kvPct: kvUsagePct, queueDepth: waitingQueue, health: "critical", latencyMs: f2.ttftP95Ms, badgeText: "RECOMPUTE 6x" },
                prom: { health: "critical", badgeText: `${alerts.length} ALERTS · ${burn}x` },
                graf: { health: "critical", badgeText: "RB-AI-005 PAGE" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m5-observability-sre/chaos/trigger_incident.py",
              symbol: "evaluate_alerts",
            },
            narrationTh: `${f2.time} (${f2.label}): KV-Cache แตะ ${kvUsagePct}%, Queue=${waitingQueue}, RECOMPUTE ${f2.preemptions} ครั้ง → ยิง ${alerts.length} Alerts + Burn Rate ${burn}×`,
          },
          {
            step: 3,
            tMs: 20000,
            plane: "control",
            packetId: "pkt-inc-03",
            label: `KEDA Scale 1 → ${keda.desired} Pods (+PVC)`,
            fromNode: "keda",
            toNode: "vllm-primary-2",
            status: "scaling",
            pdu: {
              protocol: "KEDA ScaledObject + hf-model-cache-pvc",
              before: { currentReplicas: 1, waitingQueue, kvCacheUsage: kvUsagePct / 100 },
              after: {
                t1Queue: keda.t1,
                t2Kv: keda.t2,
                desiredReplicas: keda.desired,
                spawned: ["vllm-primary-2", "vllm-primary-3"],
                cacheMount: "hf-model-cache-pvc -> /cache/huggingface",
                stabilizationWindowSeconds: 300,
                cooldownPeriodSeconds: 120,
              },
              changedKeys: ["desiredReplicas", "spawned"],
            },
            graphPatch: {
              spawnNodes: [
                {
                  id: "hf-model-cache-pvc",
                  x: 200,
                  y: 190,
                  data: {
                    label: "hf-model-cache-pvc",
                    role: "Shared RWX/Host Weight Cache",
                    guardrail: "Avoids 227.3s baked download; Mock ~9.19s / L4 ~35-75s",
                    tone: "amber",
                    specs: { Mount: "/cache/huggingface", Speedup: "24.7x" },
                    metrics: { health: "healthy", badgeText: "PVC CACHE HIT" },
                  },
                },
                {
                  id: "vllm-primary-2",
                  x: 400,
                  y: 190,
                  data: {
                    label: "vllm-primary-2",
                    port: ":8000",
                    role: "KEDA Scale-Out Replica #2",
                    guardrail: "Loads weights from hf-model-cache-pvc + preStop 60s",
                    tone: "cyan",
                    specs: { Trigger: `t1=${keda.t1}, t2=${keda.t2}`, Cache: "hf-model-cache-pvc" },
                    metrics: { kvPct: 48, queueDepth: 6, health: "scaling", badgeText: "WARMING PVC" },
                  },
                },
                {
                  id: "vllm-primary-3",
                  x: 590,
                  y: 190,
                  data: {
                    label: "vllm-primary-3",
                    port: ":8000",
                    role: "KEDA Scale-Out Replica #3",
                    guardrail: "Loads weights from hf-model-cache-pvc + preStop 60s",
                    tone: "cyan",
                    specs: { Trigger: `t1=${keda.t1}, t2=${keda.t2}`, Cache: "hf-model-cache-pvc" },
                    metrics: { kvPct: 42, queueDepth: 6, health: "scaling", badgeText: "WARMING PVC" },
                  },
                },
              ],
              spawnEdges: [
                { id: "m5-inc-e1", source: "keda", target: "vllm-primary-2", dashed: true },
                { id: "m5-inc-e2", source: "keda", target: "vllm-primary-3", dashed: true },
                { id: "m5-inc-e3", source: "hf-model-cache-pvc", target: "vllm-primary-2", dashed: true },
                { id: "m5-inc-e4", source: "hf-model-cache-pvc", target: "vllm-primary-3", dashed: true },
              ],
              nodeMetrics: {
                keda: { health: "scaling", badgeText: `SCALE 1→${keda.desired}` },
                vllm: { kvPct: 68, queueDepth: f3.waitingQueue, health: "degraded", badgeText: "DRAINING" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m5-observability-sre/chaos/trigger_incident.py",
              symbol: "keda_scale_out",
            },
            narrationTh: `${f3.time}: KEDA Dual-Trigger (t1=${keda.t1}, t2=${keda.t2} → desired=${keda.desired}) งอกโหนด vllm-primary-2 และ vllm-primary-3 พร้อม mount แคชจาก hf-model-cache-pvc`,
          },
          {
            step: 4,
            tMs: 25000,
            plane: "data",
            packetId: "pkt-inc-04",
            label: `${f4.time}: PVC Cache Loaded → 3 Pods Ready`,
            fromNode: "hf-model-cache-pvc",
            toNode: "vllm-primary-3",
            status: "cached",
            pdu: {
              protocol: "HF_HOME PVC Weight Load",
              before: { bakedImageSec: 227.3 },
              after: {
                replicasReady: 3,
                mockBootNote: "Mock <10s; Cloud L4 PVC ~35-75s (Guardrail #10)",
                ttftP95Ms: f4.ttftP95Ms,
              },
              changedKeys: ["replicasReady", "ttftP95Ms"],
            },
            graphPatch: {
              nodeMetrics: {
                vllm: { kvPct: 39, queueDepth: f4.waitingQueue, health: "healthy", latencyMs: f4.ttftP95Ms },
                "vllm-primary-2": { kvPct: 39, queueDepth: 2, health: "healthy", badgeText: "READY" },
                "vllm-primary-3": { kvPct: 39, queueDepth: 2, health: "healthy", badgeText: "READY" },
              },
            },
            codeRef: {
              file: "../handbook/SPEC_AND_STYLE_GUIDE.md",
              symbol: "guardrail-10",
            },
            narrationTh: `${f4.time}: ${f4.summary}`,
          },
          {
            step: 5,
            tMs: 40000,
            plane: "data",
            packetId: "pkt-inc-05",
            label: `${f5.time}: SLO Restored (${f5.ttftP95Ms}ms)`,
            fromNode: "prom",
            toNode: "graf",
            status: "ok",
            pdu: {
              protocol: "SLO Verification",
              before: { ttftP95Ms: 2950, preemptions: 6 },
              after: {
                ttftP95Ms: f5.ttftP95Ms,
                kvCachePct: Math.round(f5.kvCacheUsage * 1000) / 10,
                apcHitPct: f5.apcHitPct,
                preemptions: 0,
              },
              changedKeys: ["ttftP95Ms", "apcHitPct", "preemptions"],
            },
            graphPatch: {
              nodeMetrics: {
                vllm: { kvPct: 31, queueDepth: f5.waitingQueue, health: "healthy", latencyMs: f5.ttftP95Ms, badgeText: "SLO PASS" },
                prom: { health: "healthy", badgeText: "0 ALERTS" },
                graf: { health: "healthy", badgeText: `TTFT ${f5.ttftP95Ms}ms` },
                keda: { health: "healthy", badgeText: "3/3 STABLE" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m5-observability-sre/verify_m5.sh",
              symbol: "INC_2026_1111",
            },
            narrationTh: `${f5.time} (${f5.label}): ${f5.summary}`,
          },
        ],
      };
    }
  }
}
