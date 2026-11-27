import { maskThaiPii, pickEppEndpoint, simulateFailover } from "./m4Gateway";
import { calculateKedaDesiredReplicas } from "./m5Observability";

export interface SiamShieldStormInput {
  batchFlood: boolean;
  piiAttack: boolean;
  primaryBlackhole: boolean;
  kvSurge: boolean;
}

export function simulateSiamShield(input: SiamShieldStormInput) {
  const sampleText = input.piiAttack
    ? "urgent fraud check customer 1-1007-01234-56-1 tel 081-234-5678"
    : "urgent fraud check customer account-88412";
  const { masked, redactions } = maskThaiPii(sampleText);

  const primaryKv = input.kvSurge ? 0.91 : 0.34;
  const secondaryKv = input.kvSurge ? 0.89 : 0.28;
  const waiting = input.kvSurge ? 18 : 2;

  const batchPick = pickEppEndpoint(
    [
      { id: "vllm-primary-svc", prefixHitRatio: 0.85, waitingQueue: waiting, kvCacheUsage: primaryKv },
      { id: "vllm-secondary-svc", prefixHitRatio: 0.72, waitingQueue: waiting, kvCacheUsage: secondaryKv },
    ],
    "Sheddable",
  );

  const failover = simulateFailover({
    primaryLatencyMs: input.primaryBlackhole ? 3500 : 140,
    primaryHttp503: false,
    streamTimeoutMs: 3000,
  });

  const keda = calculateKedaDesiredReplicas({
    currentReplicas: 1,
    waitingQueue: waiting,
    kvCacheUsage: primaryKv,
  });

  const batchAccepted = input.batchFlood ? 10 : 3;
  const batchShed429 = input.batchFlood ? 5 : 0;
  const realtimeTtftMs = input.primaryBlackhole ? 640 : 410;
  const realtimeItlMs = 23.5;

  return {
    maskedPrompt: masked,
    piiRedactions: redactions,
    piiLeaks: 0,
    batchAccepted,
    batchShed429,
    eppShedBatch: batchPick.shed429,
    routedBackend: failover.routedBackend,
    failoverTriggered: failover.fallbackTriggered,
    desiredReplicas: keda.desired,
    realtimeTtftMs,
    realtimeItlMs,
    realtimeSloPass: realtimeTtftMs < 800 && realtimeItlMs < 30,
  };
}

export interface DodItem {
  id: string;
  code: string;
  title: string;
  maxPts: number;
  levels: { key: "none" | "needs" | "pass" | "strong"; label: string; pts: number }[];
}

export const DOD_ITEMS: DodItem[] = [
  { id: "dod1", code: "DoD #1", title: "System Design & VRAM/FinOps Math", maxPts: 20, levels: [{ key: "none", label: "0", pts: 0 }, { key: "needs", label: "8", pts: 8 }, { key: "pass", label: "17", pts: 17 }, { key: "strong", label: "20", pts: 20 }] },
  { id: "dod2", code: "DoD #2", title: "Reproducible IaC, Helm & Gateway", maxPts: 25, levels: [{ key: "none", label: "0", pts: 0 }, { key: "needs", label: "10", pts: 10 }, { key: "pass", label: "21", pts: 21 }, { key: "strong", label: "25", pts: 25 }] },
  { id: "dod3", code: "DoD #3", title: "Two-Tier Optimization Report", maxPts: 20, levels: [{ key: "none", label: "0", pts: 0 }, { key: "needs", label: "8", pts: 8 }, { key: "pass", label: "17", pts: 17 }, { key: "strong", label: "20", pts: 20 }] },
  { id: "dod4", code: "DoD #4", title: "SRE Observability, KEDA & Postmortem", maxPts: 20, levels: [{ key: "none", label: "0", pts: 0 }, { key: "needs", label: "8", pts: 8 }, { key: "pass", label: "17", pts: 17 }, { key: "strong", label: "20", pts: 20 }] },
  { id: "dod5", code: "DoD #5", title: "Architecture Defense & Interview", maxPts: 15, levels: [{ key: "none", label: "0", pts: 0 }, { key: "needs", label: "6", pts: 6 }, { key: "pass", label: "13", pts: 13 }, { key: "strong", label: "15", pts: 15 }] },
];

export const AUTO_FAIL_ITEMS = [
  { id: "af_pdpa", label: "PII 13 หลักหลุดเข้าโมเดล/Redis โดยไม่ Mask" },
  { id: "af_hfhome", label: "ลืมผูก HF_HOME=/cache/huggingface PVC" },
  { id: "af_metrics", label: "ใช้ Metric เก่า V0 หรือ KEDA สเกลจาก CPU" },
] as const;

export function computeDodScore(
  levels: Record<string, string>,
  autoFails: Record<string, boolean>,
): { total: number; autoFailCount: number; passed: boolean; label: string } {
  let total = 0;
  for (const item of DOD_ITEMS) {
    const k = levels[item.id] ?? "strong";
    const found = item.levels.find((l) => l.key === k) ?? item.levels[3];
    total += found.pts;
  }
  const autoFailCount = AUTO_FAIL_ITEMS.filter((a) => !!autoFails[a.id]).length;
  const passed = autoFailCount === 0 && total >= 85;
  const label = autoFailCount > 0 ? "AUTO-FAIL" : passed ? "MID-LEVEL READY" : "NEEDS WORK (<85)";
  return { total, autoFailCount, passed, label };
}

export const INTERVIEW_CARDS = [
  { module: "M1", q: "ทำไมแยก Model Weights ออกจาก Container Image และใช้ Bounded Queue HTTP 429?", a: "ลดขนาดอิมเมจ ~14GB → 215MB และ Cold-Start 227.3s → 9.19s (24.7×); Bounded Queue ป้องกัน Zombie Work ตาม Little's Law โดย /healthz ยังคง 200 เพื่อไม่ให้ Kubelet ฆ่า Pod" },
  { module: "M2", q: "ทำไมช่วง Prefill เป็น Compute-bound แต่ Decode เป็น Memory-bandwidth-bound?", a: "Prefill คูณเมทริกซ์ทั้ง Prompt พร้อมกัน (GEMM) ใช้ Tensor Core เต็มที่ แต่ Decode ออกทีละ 1 Token/req (GEMV) ต้องอ่าน Weights ทั้งก้อนจาก VRAM ทุก Token จึงติด Memory Bandwidth (GB/s)" },
  { module: "M3", q: "ลด --max-model-len ช่วยเพิ่ม KV-Cache Pool 4 เท่าจริงหรือไม่? และทำไม V1 ทิ้ง SWAP?", a: "ไม่จริง! ขนาด KV-Cache Pool ถูกกำหนดด้วย Quantization (AWQ/FP8) + --gpu-memory-utilization (3.36 → 16.00 GB = 4.76×); V1 ทิ้ง SWAP เพราะ PCIe ช้ากว่าการ RECOMPUTE ด้วย FlashAttention + APC" },
  { module: "M4", q: "ทำไมต้องทำ PDPA Masking ใน Pre-call Hook ก่อน Redis Cache และตั้ง num_retries: 0?", a: "ป้องกัน PII รั่วลง Redis Cache ข้ามผู้เช่า และป้องกัน Nested Retry Amplification (64×) โดยสลับ Primary→Secondary ทันทีเมื่อเกิน stream_timeout 3.0s" },
  { module: "M5", q: "ทำไม GPU_UTIL 98% ถึงหลอกตา และ KEDA ต้องใช้ Dual-Trigger (Queue + KV%)?", a: "GPU_UTIL นับแค่ว่ามี Kernel รันอยู่หรือไม่ ต้องดู SM_ACTIVE/DRAM_ACTIVE; KEDA ใช้ Queue (AverageValue) + KV Usage (Value) เพื่อสเกลก่อนเกิด RECOMPUTE Preemption" },
  { module: "M6", q: "SiamShield AI แยก Two-Tier (realtime vs batch) บนการ์ด L4 ร่วมกันอย่างไรไม่ให้ Batch กวน Realtime?", a: "ใช้ Priority-Shaped Shared Pool: Gateway RPM/TPM Cap + EPP ตัด Sheddable Batch (429) เมื่อ KV > 85% + Chunked Prefill (2048) หั่นงาน Batch ไม่ให้ขวาง Realtime ITL" },
] as const;
