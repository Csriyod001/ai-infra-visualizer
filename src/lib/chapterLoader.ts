import ch00 from "../../../handbook/chapters/00-onboarding-and-setup.md?raw";
import type { ChapterEntry } from "./ssot";

export type ChapterMeta = Omit<ChapterEntry, "content">;

export const CHAPTER_META: ChapterMeta[] = [
  {
    id: "m0",
    code: "M0",
    weeks: "ก่อนเริ่ม W1 (2 ชม.)",
    title: "บทที่ 0: การเตรียมสภาพแวดล้อมวิศวกรรมและกลยุทธ์ Hybrid 85/15",
    shortTitle: "Onboarding & Hybrid Setup",
    subtitle: "16GB Safe Budget · Shared HF_HOME · RTX 4050 & Cloud L4 Guardrails",
    gate: "Prerequisite Pass",
    dods: ["Environment Ready"],
    labDir: "scripts/check-env.sh",
    verifyCmd: "bash scripts/check-env.sh",
    simulatorName: "M0: Hybrid 85/15 & RAM Budget Planner",
    simulatorGoal: "จำลองงบ RAM 16GB/32GB เทียบ vllm-cpu vs Mock Server (<80MB) และผัง HF_HOME",
    file: "chapters/00-onboarding-and-setup.md",
  },
  {
    id: "m1",
    code: "M1",
    weeks: "สัปดาห์ที่ 1–2 (30 ชม.)",
    title: "บทที่ 1: Production Containers, Bounded Queue & IaC",
    shortTitle: "Containers, 429 & OpenTofu",
    subtitle: "uv Multi-stage · Non-root UID 10001 · Read-only RootFS · HTTP 429",
    gate: "Gate 1 (Part 1)",
    dods: ["DoD #1 (ADR-001)", "DoD #2 (IaC & CI)"],
    labDir: "labs/m1-foundations/",
    verifyCmd: "bash labs/m1-foundations/verify_m1.sh",
    simulatorName: "M1: Bounded Queue (HTTP 429) & Cold-Start Lab",
    simulatorGoal: "จำลอง Little's Law, Semaphore Load Shedding, /healthz vs /readyz และ Cold-Start",
    file: "chapters/01-foundations-containers-iac.md",
  },
  {
    id: "m2",
    code: "M2",
    weeks: "สัปดาห์ที่ 3–4 (30 ชม.)",
    title: "บทที่ 2: Kubernetes & GPU Orchestration",
    shortTitle: "K8s Probes, Helm & VRAM Math",
    subtitle: "3-Tier Probes · preStop · GQA VRAM Sizing · Time-Slicing vs MIG",
    gate: "Milestone Gate 1",
    dods: ["DoD #1 (ADR-002)", "DoD #2 (Helm)", "DoD #3 (VRAM)"],
    labDir: "labs/m2-k8s-gpu/",
    verifyCmd: "bash labs/m2-k8s-gpu/verify_m2.sh",
    simulatorName: "M2: GQA VRAM Sizing, Roofline & K8s Lifecycle",
    simulatorGoal: "คำนวณ VRAM สดตรงสูตร Python, Time-Slicing --enforce-eager และ Probe Timeline",
    file: "chapters/02-kubernetes-gpu-orchestration.md",
  },
  {
    id: "m3",
    code: "M3",
    weeks: "สัปดาห์ที่ 5–6 (30 ชม.)",
    title: "บทที่ 3: High-Performance LLM Serving (vLLM V1)",
    shortTitle: "vLLM V1, PagedAttention & FinOps",
    subtitle: "PagedAttention · APC + Chunked Prefill · AWQ/FP8 · $/1M Tokens",
    gate: "Gate 2 (Part 1)",
    dods: ["DoD #1 (FinOps 27.1%)", "DoD #3 (Optimization)"],
    labDir: "labs/m3-vllm/",
    verifyCmd: "bash labs/m3-vllm/verify_m3.sh",
    simulatorName: "M3: PagedAttention Block Allocator & vLLM V1",
    simulatorGoal: "จำลอง 16-tok KV Page Table, APC Block Hashing, RECOMPUTE และ Break-even",
    file: "chapters/03-vllm-serving-optimization.md",
  },
  {
    id: "m4",
    code: "M4",
    weeks: "สัปดาห์ที่ 7–8 (30 ชม.)",
    title: "บทที่ 4: Enterprise AI Gateway, EPP & PDPA Governance",
    shortTitle: "LiteLLM, EPP & PDPA Guardrail",
    subtitle: "Virtual Keys · Redis Cache · Modulo-11 PDPA · GAIE v1 EPP",
    gate: "Milestone Gate 2",
    dods: ["DoD #1 (ADR-003)", "DoD #2 (Gateway)", "DoD #4 (Failover)"],
    labDir: "labs/m4-gateway/",
    verifyCmd: "bash labs/m4-gateway/verify_m4.sh",
    simulatorName: "M4: AI Gateway, EPP Scoring & PDPA Flow",
    simulatorGoal: "ทดสอบ Pre-call PDPA Masking, สูตรคะแนน EPP S(i) และ Failover ~3s สดๆ",
    file: "chapters/04-ai-gateway-governance.md",
  },
  {
    id: "m5",
    code: "M5",
    weeks: "สัปดาห์ที่ 9–10 (30 ชม.)",
    title: "บทที่ 5: AI Observability, KEDA Autoscaling & SRE",
    shortTitle: "DCGM, PromQL, KEDA & Chaos",
    subtitle: "SM_ACTIVE vs GPU_UTIL · Dual-Trigger KEDA · 14.4x Burn Rate · Runbook",
    gate: "Gate 3 Prep",
    dods: ["DoD #1 (ADR-004)", "DoD #3 (Grafana/KEDA)", "DoD #4 (SRE)"],
    labDir: "labs/m5-observability-sre/",
    verifyCmd: "bash labs/m5-observability-sre/verify_m5.sh",
    simulatorName: "M5: DCGM Telemetry & KEDA Chaos Timeline",
    simulatorGoal: "จำลอง Dual-Trigger KEDA และเล่น Timeline เหตุการณ์ INC-2026-1111",
    file: "chapters/05-observability-autoscaling-sre.md",
  },
  {
    id: "m6",
    code: "M6",
    weeks: "สัปดาห์ที่ 11–12 (30 ชม.)",
    title: "บทที่ 6: Capstone — Project SiamShield AI",
    shortTitle: "Capstone: SiamShield AI",
    subtitle: "Multi-Tier (tier-realtime vs tier-batch) · Perfect Storm · 5 DoDs",
    gate: "Milestone Gate 3 (>=85/100)",
    dods: ["DoD #1", "DoD #2", "DoD #3", "DoD #4", "DoD #5"],
    labDir: "labs/m6-capstone-siamshield/",
    verifyCmd: "bash labs/m6-capstone-siamshield/verify_capstone.sh",
    simulatorName: "M6: SiamShield Perfect Storm Mission Control",
    simulatorGoal: "จำลอง Two-Tier Isolation, Perfect Storm, 5-DoD Rubric & 34 Interview Cards",
    file: "chapters/06-capstone-siamshield-ai.md",
  },
  {
    id: "m7",
    code: "M7",
    weeks: "สัปดาห์ที่ 19–21 (Block 7)",
    title: "บทที่ 7: AI Cluster Scheduling & Training Infrastructure — Kueue, DRA และ Slurm",
    shortTitle: "Kueue, DRA & Slurm Training",
    subtitle: "Cohort Borrowing · DRA v1 CEL · Young-Daly Goodput · Slurm Requeue",
    gate: "Block 7 Extension",
    dods: ["DoD #1 (ADR-005)", "DoD #2 (Kueue/DRA)", "DoD #4 (Slurm Drain)"],
    labDir: "labs/m7-cluster-training/",
    verifyCmd: "VERIFY_MODE=static bash labs/m7-cluster-training/verify_m7.sh",
    simulatorName: "M7: Kueue Cohort, DRA CEL & Slurm Training Lab",
    simulatorGoal: "จำลอง Kueue Cohort Borrowing & SIGTERM exit 143, DRA v1 CEL compareTo และ Slurm Multi-Node Requeue",
    file: "chapters/07-cluster-training-kueue-dra-slurm.md",
  },
];

const CHAPTER_LOADERS: Record<string, () => Promise<string>> = {
  m0: async () => ch00,
  m1: () => import("../../../handbook/chapters/01-foundations-containers-iac.md?raw").then((m) => m.default),
  m2: () => import("../../../handbook/chapters/02-kubernetes-gpu-orchestration.md?raw").then((m) => m.default),
  m3: () => import("../../../handbook/chapters/03-vllm-serving-optimization.md?raw").then((m) => m.default),
  m4: () => import("../../../handbook/chapters/04-ai-gateway-governance.md?raw").then((m) => m.default),
  m5: () => import("../../../handbook/chapters/05-observability-autoscaling-sre.md?raw").then((m) => m.default),
  m6: () => import("../../../handbook/chapters/06-capstone-siamshield-ai.md?raw").then((m) => m.default),
  m7: () => import("../../../handbook/chapters/07-cluster-training-kueue-dra-slurm.md?raw").then((m) => m.default),
};

const contentCache = new Map<string, string>([["m0", ch00]]);
const inflightLoads = new Map<string, Promise<string>>();

export const getChapterMetaById = (id: string): ChapterMeta =>
  CHAPTER_META.find((c) => c.id === id) ?? CHAPTER_META[0];

export const getCachedChapterContent = (id: string): string | null =>
  contentCache.get(id) ?? null;

export async function loadChapterContent(id: string): Promise<string> {
  const cached = contentCache.get(id);
  if (cached !== undefined) return cached;

  const inflight = inflightLoads.get(id);
  if (inflight) return inflight;

  const loader = CHAPTER_LOADERS[id] ?? CHAPTER_LOADERS.m0;
  const promise = loader()
    .then((text) => {
      contentCache.set(id, text);
      return text;
    })
    .finally(() => {
      inflightLoads.delete(id);
    });
  inflightLoads.set(id, promise);
  return promise;
}

export function prefetchChapter(id: string): void {
  if (!contentCache.has(id) && !inflightLoads.has(id)) {
    void loadChapterContent(id);
  }
}

export async function loadAllChaptersForSearch(): Promise<ChapterEntry[]> {
  const contents = await Promise.all(CHAPTER_META.map((m) => loadChapterContent(m.id)));
  return CHAPTER_META.map((meta, idx) => ({ ...meta, content: contents[idx] }));
}
