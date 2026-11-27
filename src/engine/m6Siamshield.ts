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

export interface InterviewCard {
  id: string;
  module: "M1" | "M2" | "M3" | "M4" | "M5" | "M6";
  q: string;
  a: string;
}

export const INTERVIEW_CARDS: readonly InterviewCard[] = [
  // M1 (4 cards)
  {
    id: "m1-q1",
    module: "M1",
    q: "M1-Q1: ทำไมต้องแยก Model Weights ออกจาก Container Image และผลต่อ Cold-Start ตอน Scale-up?",
    a: "การฝัง Weights ใน Image ทำให้ขนาดบวม ~14GB และดึงอิมเมจใหม่ช้า (227.3s); การแยก Code (215MB, multi-stage uv + UV_COMPILE_BYTECODE=1) แล้วผูก Shared HF_HOME=/cache/huggingface PVC ลด Cold-Start เหลือ 9.19s (เร็วขึ้น 24.7×)",
  },
  {
    id: "m1-q2",
    module: "M1",
    q: "M1-Q2: การตั้งค่า runAsNonRoot (UID 10001) และ readOnlyRootFilesystem: true ทำอย่างไรไม่ให้ไลบรารี AI พัง?",
    a: "แยกส่วนที่ต้องเขียนไฟล์ออกเป็น emptyDir (/tmp) และ PVC (/cache/huggingface) พร้อมกำหนด env HF_HOME, HOME, TMPDIR ให้ชี้ไปยัง path ที่ mount แบบ writable ส่วน rootfs อื่นล็อกอ่านอย่างเดียว",
  },
  {
    id: "m1-q3",
    module: "M1",
    q: "M1-Q3: Bounded Queue (HTTP 429) vs Unbounded Queue ต่างกันอย่างไร และทำไมต้องแยก /healthz กับ /readyz?",
    a: "ตาม Little's Law L = λW หากปล่อยคิวไม่จำกัดจะเกิด Zombie Work และ OOM; Bounded Semaphore ปฏิเสธส่วนเกินด้วย 429 ทันที (<2ms) ส่วน /healthz ตรวจแค่ event loop (คืน 200 เสมอไม่ให้ Kubelet รีสตาร์ตพอด) ขณะที่ /readyz คืน 503 เมื่อ HF_HOME พังหรือคิวเต็ม",
  },
  {
    id: "m1-q4",
    module: "M1",
    q: "M1-Q4: ออกแบบสายพาน CI/CD สำหรับ OpenTofu และป้องกัน Configuration Drift อย่างไร?",
    a: "ใช้ Remote State + State Locking, รัน fmt/validate/trivy/plan บน PR (ห้าม apply อัตโนมัติก่อน review), และตั้ง scheduled drift detection + บังคับ tag/budget TTL (auto-terminate <= 180m) สำหรับ Cloud GPU",
  },

  // M2 (5 cards)
  {
    id: "m2-q1",
    module: "M2",
    q: "M2-Q1: คำนวณ GQA VRAM สดอย่างไร และเมื่อโมเดลไม่พอดีการ์ด L4 24GB ควรแก้อย่างไร?",
    a: "VRAM = Weights(P·B_param) + KV(2·L·H_kv·d_head·B_kv·S·C) + Overhead; เช่น Llama-3.1-8B FP16 S=8192 C=32 ใช้ ~52.9 GB เกิน L4 24GB แก้ด้วยการ Quantize เป็น AWQ/FP8, ปรับ --gpu-memory-utilization (0.90-0.92), หรือใช้ TP=2",
  },
  {
    id: "m2-q2",
    module: "M2",
    q: "M2-Q2: ทำไมช่วง Prefill เป็น Compute-bound แต่ Decode เป็น Memory-bandwidth-bound?",
    a: "Prefill ประมวลผล Prompt ทั้งก้อนพร้อมกันแบบ GEMM จึงใช้ Tensor Core เต็มที่ (Compute-bound) แต่ Decode สร้างทีละ 1 Token ต่อคำขอแบบ GEMV ต้องอ่าน Weights ทั้งก้อนจาก VRAM ทุก Token จึงติด Memory Bandwidth (GB/s)",
  },
  {
    id: "m2-q3",
    module: "M2",
    q: "M2-Q3: ปัญหา CUDA Context & CUDA Graph Tax เมื่อทำ GPU Time-Slicing คืออะไร และแก้ด้วย flag ใด?",
    a: "แต่ละ Pod บน Time-Slicing แย่งกันจอง CUDA Context + CUDA Graph (~2.2-2.5 GB/pod) เสี่ยง OOM ข้าม Pod; ต้องเปิด --enforce-eager เพื่อปิด CUDA Graph ลด overhead เหลือ ~0.70 GB/pod (ประหยัด ~1.5 GB/pod)",
  },
  {
    id: "m2-q4",
    module: "M2",
    q: "M2-Q4: กลยุทธ์ RollingUpdate เมื่อคลัสเตอร์มี GPU พอดีเป๊ะ (Zero Spare GPUs) ต้องตั้งค่าอย่างไร?",
    a: "ห้ามใช้ maxSurge: 1 เพราะ Pod ใหม่จะติด Pending (Insufficient nvidia.com/gpu) จนเกิด Deadlock; ต้องตั้ง maxSurge: 0, maxUnavailable: 1 เพื่อถอดพอดเก่าออกก่อนแล้วค่อยสร้างพอดใหม่",
  },
  {
    id: "m2-q5",
    module: "M2",
    q: "M2-Q5: ออกแบบ Kubernetes 3-Tier Probes และ Graceful Shutdown สำหรับโมเดลขนาดใหญ่อย่างไร?",
    a: "ใช้ startupProbe ระงับ livenessProbe ระหว่างโหลด Weights (35-75s บน PVC), readinessProbe ผูก /readyz, livenessProbe ผูก /healthz, และใส่ preStop sleep 5s + terminationGracePeriodSeconds >= 60s เพื่อลด HTTP 502 จาก 4.8% เหลือ 0.0%",
  },

  // M3 (6 cards)
  {
    id: "m3-q1",
    module: "M3",
    q: "M3-Q1: PagedAttention แก้ปัญหา Memory Fragmentation ของ KV-Cache อย่างไร?",
    a: "แบ่ง KV-Cache เป็น Physical Blocks ขนาดคงที่ (16 tokens/block) แยกจาก Logical sequence ผ่าน Block Table ทำให้ไม่ต้องจอง VRAM ต่อเนื่องขนาดใหญ่ ลด external fragmentation เหลือ 0% และแชร์ prefix blocks ร่วมกันได้",
  },
  {
    id: "m3-q2",
    module: "M3",
    q: "M3-Q2: พฤติกรรมเริ่มต้นของ vLLM V1 Engine คืออะไร และทำไมจึงยกเลิก SWAP เหลือแค่ RECOMPUTE?",
    a: "vLLM V1 เปิด Automatic Prefix Caching (APC) และ Unified Chunked Prefill เป็นค่าเริ่มต้น (baseline ต้องปิดด้วย --no-enable-prefix-caching); และยกเลิก SWAP เพราะการก๊อปปี้ผ่าน PCIe ช้ากว่าการ RECOMPUTE ด้วย FlashAttention + APC",
  },
  {
    id: "m3-q3",
    module: "M3",
    q: "M3-Q3: การลด --max-model-len ช่วยเพิ่มขนาด KV-Cache Pool 4 เท่าจริงหรือไม่?",
    a: "ไม่จริง! --max-model-len แค่จำกัดความยาวสูงสุดต่อคำขอ; KV-Cache Pool เพิ่ม >3-4× (3.36 → 16.00 GB = 4.76×) มาจาก Quantization (BF16 → INT4 AWQ/FP8) ร่วมกับ --gpu-memory-utilization 0.92 เท่านั้น",
  },
  {
    id: "m3-q4",
    module: "M3",
    q: "M3-Q4: จูน Unified Chunked Prefill (--max-num-batched-tokens) อย่างไรเพื่อสมดุล TTFT กับ ITL?",
    a: "ค่าใหญ่เกินไป (เช่น 8192+) ทำให้ Prefill ยาวขวาง Decode จน ITL พุ่ง; ค่าเล็กเกินไปทำให้ TTFT ของ Prompt ยาวช้าลง ค่าสมดุลสำหรับ L4 (24GB) เช่น 2048 ช่วยคุม p95 ITL < 30ms แม้มีโหลดผสม",
  },
  {
    id: "m3-q5",
    module: "M3",
    q: "M3-Q5: วิเคราะห์ Unit Economics ของ vLLM Self-Hosted vs Managed API ($0.60/1M tokens)?",
    a: "บน L4 Spot ($0.85/hr, 1,450 tok/s peak) จุดคุ้มทุน Break-even อยู่ที่ 27.1% utilization; ที่ 50% utilization ต้นทุนเหลือ $0.33/1M tokens ประหยัดกว่า Managed API ถึง 45.7%",
  },
  {
    id: "m3-q6",
    module: "M3",
    q: "M3-Q6 (2026 Extension): Disaggregated Prefill-Decode (PD) คืออะไร และ Quantization ต้องผ่าน Eval Gate ใด?",
    a: "PD Disaggregation แยก Node สำหรับ Prefill (Compute-bound) ออกจาก Decode (BW-bound) ไม่ให้ Prefill กวน ITL; และทุกครั้งที่ Quantize (AWQ/FP8) ต้องรัน Thai/JSON Eval Gate เทียบ BF16 baseline เสมอ",
  },

  // M4 (4 cards)
  {
    id: "m4-q1",
    module: "M4",
    q: "M4-Q1: ทำไม Round-Robin ถึงล้มเหลวกับ LLM และ K8s GAIE v1 Endpoint Picker (EPP) แก้อย่างไร?",
    a: "Round-Robin ไม่สน KV-Cache และ Prefix Locality ทำให้ Cache miss ซ้ำซ้อน; EPP คำนวณคะแนน S(i) = 2.0·HitRatio - 3.0·(Q/32) - 2.5·KV% เพื่อส่งคำขอไปยัง Pod ที่มี prefix cache ร้อนและคิวว่างที่สุด พร้อมตัด Sheddable 429 เมื่อ KV >= 85%",
  },
  {
    id: "m4-q2",
    module: "M4",
    q: "M4-Q2: ป้องกัน Retry Storm (64× Amplification) และตั้งค่า Timeout สำหรับ SSE Streaming อย่างไร?",
    a: "ตั้ง num_retries: 0 ใน LiteLLM Proxy เพื่อไม่ให้เกิด nested retries ซ้อนกับ client/K8s และกำหนด stream_timeout: 3.0s (TTFT) เพื่อสลับไป Secondary Pod ทันที (Prod failover ~3.0-3.5s, Mock ~60ms)",
  },
  {
    id: "m4-q3",
    module: "M4",
    q: "M4-Q3: ออกแบบ Multi-Tenant Rate Limiting ด้วย Virtual Keys (RPM vs TPM) อย่างไร?",
    a: "บังคับโควตา 2 มิติผ่าน LiteLLM + Redis ทั้ง RPM (Requests/min) และ TPM (Tokens/min) แยกตาม Virtual Key เช่น sk-realtime-team (120 RPM) vs sk-batch-team (10 RPM) เพื่อกัน Noisy Neighbor",
  },
  {
    id: "m4-q4",
    module: "M4",
    q: "M4-Q4: ทำไมต้องทำ PDPA Masking (Modulo-11) ใน Pre-Call Hook ก่อนเข้า Redis Cache?",
    a: "ป้องกันเลขบัตรประชาชน 13 หลักและเบอร์โทรหลุดลง Redis Exact Cache ข้ามผู้เช่าหรือส่งออกไปยัง LLM โดย Mask เป็น <THAI_ID_REDACTED> / <THAI_PHONE_REDACTED> ก่อนสร้าง cache key (OWASP LLM Top 10 2025)",
  },

  // M5 (5 cards)
  {
    id: "m5-q1",
    module: "M5",
    q: "M5-Q1: ทำไม DCGM_FI_DEV_GPU_UTIL 98% ถึงหลอกตา และต้องดู Metric ใดแทน?",
    a: "GPU_UTIL นับแค่สัดส่วนเวลาที่มี Kernel รันอยู่บน GPU (แม้ใช้ SM แค่ 18% ช่วง Decode ก็ขึ้น 98%); ต้องใช้ DCGM_FI_PROF_SM_ACTIVE คู่กับ DRAM_ACTIVE เพื่อแยกคอขวด Compute vs Memory Bandwidth",
  },
  {
    id: "m5-q2",
    module: "M5",
    q: "M5-Q2: ทำไมต้องใช้ Dual-Trigger KEDA ผูกกับ Waiting Queue และ KV-Cache แทน CPU/Memory?",
    a: "CPU/RAM ของ Pod แทบไม่ขยับขณะ GPU อิ่มตัว; KEDA จึงต้องใช้ Trigger 1 (vllm:num_requests_waiting > 5) ร่วมกับ Trigger 2 (vllm:kv_cache_usage_perc > 0.80) เพื่อสเกลออกก่อนเกิด RECOMPUTE Preemption",
  },
  {
    id: "m5-q3",
    module: "M5",
    q: "M5-Q3: แก้ปัญหา Cold-Start ตอน Autoscale-Out และป้องกันคำขอ SSE หลุดตอน Scale-In อย่างไร?",
    a: "Scale-Out ใช้ Shared HF_HOME PVC + pre-warmed image ลดเวลา boot จาก ~4 นาทีเหลือ 35-75s (Prod) และตั้ง Scale-In stabilizationWindowSeconds (300s) + preStop 60s drain ให้สตรีมเก่าจบครบ",
  },
  {
    id: "m5-q4",
    module: "M5",
    q: "M5-Q4: เขียน PromQL สำหรับ vLLM V1 Prefix Cache Hit Rate และ TTFT p95 อย่างไรให้ปลอดภัย?",
    a: "ใช้ V1 metric vllm:prefix_cache_hits_total / clamp_min(vllm:prefix_cache_queries_total, 1e-9) เพื่อกันหารด้วยศูนย์ และ TTFT p95 ใช้ histogram_quantile(0.95, sum by (le) (rate(vllm:time_to_first_token_seconds_bucket[5m])))",
  },
  {
    id: "m5-q5",
    module: "M5",
    q: "M5-Q5: วินิจฉัยเหตุการณ์ INC-2026-1111 ที่ Prefix Cache Hit Rate ตกเป็น 0% กะทันหันอย่างไร?",
    a: "ตรวจสอบ System Prompt ของ client ว่ามี dynamic prefix (เช่น timestamp/request_id) แทรกหน้าข้อความหรือไม่ เพราะ APC hash แบบ chained block ถ้าตัวอักษรแรกเปลี่ยน hash ทั้งสายจะ miss 100%",
  },

  // M6 (5 cards)
  {
    id: "m6-q1",
    module: "M6",
    q: "M6-Q1: SiamShield AI แยก tier-realtime กับ tier-batch บนการ์ด L4 ร่วมกันอย่างไรไม่ให้ Batch กวน Realtime?",
    a: "ใช้ Priority-Shaped Shared Pool: LiteLLM จำกัดโควตา Batch, EPP ตัด Sheddable Batch (429) ทันทีเมื่อ KV >= 85%, และเปิด Chunked Prefill (2048) หั่นงาน Batch ทำให้ Realtime คุม p95 TTFT < 800ms และ ITL < 30ms",
  },
  {
    id: "m6-q2",
    module: "M6",
    q: "M6-Q2: ไล่เรียง Request Lifecycle 1 คำขอใน SiamShield AI ตั้งแต่ต้นจนจบ?",
    a: "Client → LiteLLM (:4000) ตรวจ Virtual Key RPM/TPM → Pre-call PDPA Masking → ตรวจ Redis (:6379) → ส่งต่อ GAIE EPP (:9002) คำนวณ S(i) → vLLM V1 AWQ (:8000) ชี้ HF_HOME PVC → Stream SSE กลับ + อัปเดต Prometheus/DCGM",
  },
  {
    id: "m6-q3",
    module: "M6",
    q: "M6-Q3: พิสูจน์ความเชื่อมโยงระหว่าง PDPA PII Masking กับการเพิ่มอัตรา Cache Hit?",
    a: "เมื่อ Mask เลขบัตร/เบอร์โทรที่ต่างกันในแต่ละคำขอให้เป็น token กลาง (<THAI_ID_REDACTED>) คำขอรูปแบบเดียวกันจากลูกค้าหลายรายจะกลายเป็น Prompt เดียวกัน เพิ่มอัตรา Hit ทั้งใน Redis Exact Cache และ vLLM APC",
  },
  {
    id: "m6-q4",
    module: "M6",
    q: "M6-Q4: ป้องกันจุดอ่อนของ Autoscaling (Thrashing / Scale-to-Zero / Cold-Start) บนโมเดลใหญ่ได้อย่างไร?",
    a: "ตั้ง minReplicaCount >= 1 (ห้าม scale-to-zero สำหรับ tier-realtime), ใช้ Dual-Trigger KEDA, cooldownPeriod + stabilizationWindowSeconds ป้องกัน flapping, และผูก Shared HF_HOME PVC",
  },
  {
    id: "m6-q5",
    module: "M6",
    q: "M6-Q5: วิเคราะห์ FinOps เมื่อขยายระบบ SiamShield จาก 2 GPUs ไปสู่ 20 GPUs?",
    a: "ใช้ Base Capacity (เช่น 8-12 GPUs สำหรับ baseline 24h) ด้วย Reserved Instance ลดต้นทุนต่อชั่วโมง + Burst Capacity ด้วย Spot/Preemptible + Multi-AZ Failover โดยยังคง Break-even ต่ำกว่า API ($0.33 vs $0.60/1M) และคุม Burn Rate 14.4×",
  },
];
