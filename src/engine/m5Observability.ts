export function calculateKedaDesiredReplicas(input: {
  currentReplicas: number;
  waitingQueue: number;
  kvCacheUsage: number;
  queueThreshold?: number;
  kvThreshold?: number;
  minReplicas?: number;
  maxReplicas?: number;
}): { desired: number; t1: number; t2: number } {
  const qThresh = input.queueThreshold ?? 5;
  const kvThresh = input.kvThreshold ?? 0.8;
  const minRep = input.minReplicas ?? 1;
  const maxRep = input.maxReplicas ?? 3;

  const t1 = input.waitingQueue > 0 ? Math.ceil(input.waitingQueue / qThresh) : minRep;
  const t2 = input.kvCacheUsage > 0 ? Math.ceil(input.currentReplicas * (input.kvCacheUsage / kvThresh)) : minRep;
  const desired = Math.min(maxRep, Math.max(minRep, t1, t2));
  return { desired, t1, t2 };
}

export function evaluatePrometheusAlerts(snapshot: {
  kvCacheUsage: number;
  preemptionsTotal: number;
  ttftP95Ms: number;
}): string[] {
  const fired: string[] = [];
  if (snapshot.kvCacheUsage > 0.85) fired.push("VLLMKVCacheSaturationWarning");
  if (snapshot.preemptionsTotal > 0) fired.push("VLLMPreemptionThrashingCritical");
  if (snapshot.ttftP95Ms > 800) fired.push("VLLMHighTTFTBurnRateCritical");
  return fired;
}

export function computeBurnRate(errorRatePct: number, sloPct = 99.9): number {
  return Math.round((errorRatePct / Math.max(0.001, 100 - sloPct)) * 10) / 10;
}

export interface IncidentFrame {
  time: string;
  label: string;
  replicas: number;
  waitingQueue: number;
  kvCacheUsage: number;
  apcHitPct: number;
  ttftP95Ms: number;
  preemptions: number;
  summary: string;
}

export const INC_2026_1111_TIMELINE: IncidentFrame[] = [
  { time: "T+00s", label: "Healthy Baseline", replicas: 1, waitingQueue: 1, kvCacheUsage: 0.22, apcHitPct: 89.4, ttftP95Ms: 380, preemptions: 0, summary: "ระบบปกติ Prefix Cache Hit 89.4% และ TTFT p95 อยู่ใน SLO (<800ms)" },
  { time: "T+05s", label: "Dynamic Timestamp Bug", replicas: 1, waitingQueue: 6, kvCacheUsage: 0.64, apcHitPct: 0.0, ttftP95Ms: 1120, preemptions: 0, summary: "แอปใส่ timestamp บรรทัดแรกของ System Prompt → Prefix Hit ร่วงเป็น 0.0%!" },
  { time: "T+15s", label: "KV Saturation & Preemptions", replicas: 1, waitingQueue: 18, kvCacheUsage: 0.94, apcHitPct: 0.0, ttftP95Ms: 2950, preemptions: 6, summary: "KV-Cache แตะ 94%, เกิด RECOMPUTE Preemptions 6 ครั้ง, ยิง Alert 3 ตัว + Burn Rate 14.4×" },
  { time: "T+20s", label: "KEDA Scale-Out Triggered", replicas: 2, waitingQueue: 12, kvCacheUsage: 0.68, apcHitPct: 0.0, ttftP95Ms: 1450, preemptions: 1, summary: "KEDA คำนวณ Dual Trigger (t1=4, t2=2 → cap=3) บูต Pod ใหม่จาก HF_HOME PVC" },
  { time: "T+25s", label: "3 Replicas Ready", replicas: 3, waitingQueue: 4, kvCacheUsage: 0.39, apcHitPct: 45.0, ttftP95Ms: 620, preemptions: 0, summary: "3 Replicas พร้อมรับโหลด (Mock <10s; Cloud L4 PVC ~35-75s) คิวเริ่มระบาย" },
  { time: "T+40s", label: "SLO Restored", replicas: 3, waitingQueue: 2, kvCacheUsage: 0.313, apcHitPct: 88.0, ttftP95Ms: 490, preemptions: 0, summary: "กู้คืนสำเร็จ: TTFT p95 490ms (<800ms SLA) และ 0 dropped streaming requests" },
];
