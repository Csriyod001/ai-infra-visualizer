export interface SectionPresetSuggestion {
  presetId: string;
  label: string;
  description: string;
}

export function getSectionPresetSuggestion(
  chapterId: string,
  sectionId: string | null,
): SectionPresetSuggestion | null {
  if (!sectionId) return null;
  const s = sectionId.toLowerCase();

  switch (chapterId) {
    case "m0":
      if (s.includes("oom") || s.includes("16gb") || s.includes("budget")) {
        return { presetId: "oom-trap", label: "16GB OOM Trap", description: "2× 1.5B vllm-cpu (25.2 GB)" };
      }
      if (s.includes("mock") || s.includes("hybrid") || s.includes("hfhome")) {
        return { presetId: "mock-safe", label: "16GB Mock Safe", description: "Mock vLLM stack (6.36 GB)" };
      }
      return null;

    case "m1":
      if (s.includes("probe") || s.includes("healthz") || s.includes("readyz")) {
        return { presetId: "hf-unmount", label: "Unmount HF_HOME", description: "จำลอง /readyz 503 vs /healthz 200" };
      }
      if (s.includes("429") || s.includes("queue") || s.includes("bounded") || s.includes("little")) {
        return { presetId: "bounded-429", label: "Bounded 429 Burst", description: "λ=50 req/s vs μ=16 req/s" };
      }
      return null;

    case "m2":
      if (s.includes("time-slicing") || s.includes("eager") || s.includes("4050")) {
        return { presetId: "rtx4050", label: "RTX 4050 + eager", description: "6GB Time-Slicing + --enforce-eager" };
      }
      if (s.includes("probe") || s.includes("rolling") || s.includes("deadlock") || s.includes("zero")) {
        return { presetId: "zero-spare", label: "Zero-Spare Chaos", description: "จำลอง maxSurge: 1 Deadlock" };
      }
      if (s.includes("awq") || s.includes("quant")) {
        return { presetId: "qwen-awq", label: "Qwen2.5-7B AWQ", description: "L4 24GB Fits GPU" };
      }
      if (s.includes("vram") || s.includes("gqa") || s.includes("oom") || s.includes("math")) {
        return { presetId: "llama-fp16", label: "Llama-8B FP16 OOM", description: "52.9 GB > 24 GB L4" };
      }
      return null;

    case "m3":
      if (s.includes("preempt") || s.includes("recompute") || s.includes("bf16") || s.includes("swap")) {
        return { presetId: "config-a", label: "Config A (RECOMPUTE)", description: "BF16 + ปิด APC เกิด Preemption" };
      }
      if (s.includes("paged") || s.includes("apc") || s.includes("prefix") || s.includes("finops") || s.includes("economic")) {
        return { presetId: "config-c", label: "Config C (4.76× Pool)", description: "AWQ + util 0.92 + APC" };
      }
      return null;

    case "m4":
      if (s.includes("pdpa") || s.includes("pii") || s.includes("owasp")) {
        return { presetId: "pdpa-strict", label: "PDPA Modulo-11", description: "เปิด Strict Checksum Masking" };
      }
      if (s.includes("epp") || s.includes("shed") || s.includes("routing") || s.includes("inferencepool")) {
        return { presetId: "epp-sheddable", label: "EPP Sheddable 429", description: "จำลอง Sheddable Load Shedding" };
      }
      if (s.includes("failover") || s.includes("timeout") || s.includes("retry")) {
        return { presetId: "failover-spike", label: "Failover 3.0s Drill", description: "Primary 3500ms -> Secondary" };
      }
      return null;

    case "m5":
      if (s.includes("dcgm") || s.includes("smactive") || s.includes("gpuutil") || s.includes("prefill")) {
        return { presetId: "dcgm-prefill", label: "DCGM Prefill Profile", description: "SM_ACTIVE 0.86 vs Decode 0.18" };
      }
      if (s.includes("keda") || s.includes("chaos") || s.includes("inc") || s.includes("burn")) {
        return { presetId: "keda-surge", label: "KEDA Surge (3 Pods)", description: "Queue=18, KV=94% -> 3 replicas" };
      }
      return null;

    case "m6":
      if (s.includes("rubric") || s.includes("dod")) {
        return { presetId: "dod-check", label: "5-DoD Rubric", description: "ตรวจเกณฑ์ Mid-Level >= 85/100" };
      }
      if (s.includes("storm") || s.includes("two-tier") || s.includes("realtime") || s.includes("batch")) {
        return { presetId: "perfect-storm", label: "Perfect Storm Drill", description: "เปิด Chaos 4 แกนพร้อมกัน" };
      }
      return null;

    default:
      return null;
  }
}
