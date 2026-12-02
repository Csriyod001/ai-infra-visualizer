export interface SectionPresetSuggestion {
  presetId: string;
  traceScenarioId: string;
  label: string;
  description: string;
}

const PRESET_TO_TRACE_SCENARIO: Record<string, Record<string, string>> = {
  m0: {
    "oom-trap": "m0-16gb-oom-trap",
    "mock-safe": "m0-16gb-safe",
  },
  m1: {
    "hf-unmount": "m1-unmount-hf-home",
    "bounded-429": "m1-bounded-429-vs-zombie",
  },
  m2: {
    rtx4050: "m2-timeslicing-eager",
    "zero-spare": "m2-zero-spare-deadlock",
    "qwen-awq": "m2-timeslicing-eager",
    "llama-fp16": "m2-3tier-probes",
  },
  m3: {
    "config-a": "m3-config-a-recompute",
    "config-b": "m3-config-b-apc",
    "config-c": "m3-config-c-awq",
    "config-d": "m3-config-d-fp8",
  },
  m4: {
    "pdpa-strict": "m4-strict-mod11",
    "epp-sheddable": "m4-epp-sheddable-429",
    "failover-spike": "m4-failover-503",
  },
  m5: {
    "dcgm-prefill": "m5-dcgm-trap",
    "keda-surge": "m5-inc-2026-1111",
  },
  m6: {
    "dod-check": "m6-normal-two-tier",
    "perfect-storm": "m6-perfect-storm",
  },
  m7: {
    "kueue-preempt": "m7-kueue-borrow-preempt",
    "dra-cel": "m7-dra-cel-select",
    "slurm-requeue": "m7-slurm-drain-requeue",
  },
};

export function getTraceScenarioForPreset(chapterId: string, presetId: string): string | null {
  return PRESET_TO_TRACE_SCENARIO[chapterId]?.[presetId] ?? null;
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
        return {
          presetId: "oom-trap",
          traceScenarioId: "m0-16gb-oom-trap",
          label: "16GB OOM Trap",
          description: "2× 1.5B vllm-cpu (25.2 GB)",
        };
      }
      if (s.includes("mock") || s.includes("hybrid") || s.includes("hfhome")) {
        return {
          presetId: "mock-safe",
          traceScenarioId: "m0-16gb-safe",
          label: "16GB Mock Safe",
          description: "Mock vLLM stack (6.36 GB)",
        };
      }
      return null;

    case "m1":
      if (s.includes("probe") || s.includes("healthz") || s.includes("readyz")) {
        return {
          presetId: "hf-unmount",
          traceScenarioId: "m1-unmount-hf-home",
          label: "Unmount HF_HOME",
          description: "จำลอง /readyz 503 vs /healthz 200",
        };
      }
      if (s.includes("429") || s.includes("queue") || s.includes("bounded") || s.includes("little")) {
        return {
          presetId: "bounded-429",
          traceScenarioId: "m1-bounded-429-vs-zombie",
          label: "Bounded 429 Burst",
          description: "λ=50 req/s vs μ=16 req/s",
        };
      }
      return null;

    case "m2":
      if (s.includes("time-slicing") || s.includes("eager") || s.includes("4050")) {
        return {
          presetId: "rtx4050",
          traceScenarioId: "m2-timeslicing-eager",
          label: "RTX 4050 + eager",
          description: "6 GiB Time-Slicing + --enforce-eager",
        };
      }
      if (s.includes("probe") || s.includes("rolling") || s.includes("deadlock") || s.includes("zero")) {
        return {
          presetId: "zero-spare",
          traceScenarioId: "m2-zero-spare-deadlock",
          label: "Zero-Spare Chaos",
          description: "จำลอง maxSurge: 1 Deadlock",
        };
      }
      if (s.includes("awq") || s.includes("quant")) {
        return {
          presetId: "qwen-awq",
          traceScenarioId: "m2-timeslicing-eager",
          label: "Qwen2.5-7B AWQ",
          description: "L4 22.50 GiB ECC-usable Fits GPU",
        };
      }
      if (s.includes("vram") || s.includes("gqa") || s.includes("oom") || s.includes("math")) {
        return {
          presetId: "llama-fp16",
          traceScenarioId: "m2-3tier-probes",
          label: "Llama-8B FP16 OOM",
          description: "49.46 GiB > 22.50 GiB L4",
        };
      }
      return null;

    case "m3":
      if (s.includes("fp8")) {
        return {
          presetId: "config-d",
          traceScenarioId: "m3-config-d-fp8",
          label: "Config D (FP8+FP8KV)",
          description: "10.93 GiB KV Pool, 1,040 tok/s",
        };
      }
      if (s.includes("config-b") || s.includes("bf16+apc")) {
        return {
          presetId: "config-b",
          traceScenarioId: "m3-config-b-apc",
          label: "Config B (BF16+APC)",
          description: "เปิด APC บน BF16 (475.0 tok/s)",
        };
      }
      if (s.includes("preempt") || s.includes("recompute") || s.includes("bf16") || s.includes("swap")) {
        return {
          presetId: "config-a",
          traceScenarioId: "m3-config-a-recompute",
          label: "Config A (RECOMPUTE)",
          description: "BF16 + ปิด APC เกิด Preemption",
        };
      }
      if (s.includes("paged") || s.includes("apc") || s.includes("prefix") || s.includes("finops") || s.includes("economic")) {
        return {
          presetId: "config-c",
          traceScenarioId: "m3-config-c-awq",
          label: "Config C (4.41× Pool)",
          description: "AWQ + util 0.92 + APC",
        };
      }
      return null;

    case "m4":
      if (s.includes("pdpa") || s.includes("pii") || s.includes("owasp")) {
        return {
          presetId: "pdpa-strict",
          traceScenarioId: "m4-strict-mod11",
          label: "PDPA Modulo-11",
          description: "เปิด Strict Checksum Masking",
        };
      }
      if (s.includes("epp") || s.includes("shed") || s.includes("routing") || s.includes("inferencepool")) {
        return {
          presetId: "epp-sheddable",
          traceScenarioId: "m4-epp-sheddable-429",
          label: "EPP Sheddable 429",
          description: "จำลอง Sheddable Load Shedding",
        };
      }
      if (s.includes("failover") || s.includes("timeout") || s.includes("retry")) {
        return {
          presetId: "failover-spike",
          traceScenarioId: "m4-failover-503",
          label: "Failover 3.0s Drill",
          description: "Primary 3500ms -> Secondary",
        };
      }
      return null;

    case "m5":
      if (s.includes("dcgm") || s.includes("smactive") || s.includes("gpuutil") || s.includes("prefill")) {
        return {
          presetId: "dcgm-prefill",
          traceScenarioId: "m5-dcgm-trap",
          label: "DCGM Prefill Profile",
          description: "SM_ACTIVE 0.86 vs Decode 0.18",
        };
      }
      if (s.includes("keda") || s.includes("chaos") || s.includes("inc") || s.includes("burn")) {
        return {
          presetId: "keda-surge",
          traceScenarioId: "m5-inc-2026-1111",
          label: "KEDA Surge (3 Pods)",
          description: "Queue=18, KV=94% -> 3 replicas",
        };
      }
      return null;

    case "m6":
      if (s.includes("rubric") || s.includes("dod")) {
        return {
          presetId: "dod-check",
          traceScenarioId: "m6-normal-two-tier",
          label: "5-DoD Rubric",
          description: "ตรวจเกณฑ์ Mid-Level >= 85/100",
        };
      }
      if (s.includes("storm") || s.includes("two-tier") || s.includes("realtime") || s.includes("batch")) {
        return {
          presetId: "perfect-storm",
          traceScenarioId: "m6-perfect-storm",
          label: "Perfect Storm Drill",
          description: "เปิด Chaos 4 แกนพร้อมกัน",
        };
      }
      return null;

    case "m7":
      if (/\bdra\b/.test(s) || s.includes("cel") || s.includes("deviceclass") || s.includes("resourceclaim")) {
        return {
          presetId: "dra-cel",
          traceScenarioId: "m7-dra-cel-select",
          label: "DRA v1 CEL (20Gi)",
          description: 'คัดกรอง GPU ด้วย compareTo(quantity("20Gi")) >= 0',
        };
      }
      if (
        s.includes("slurm") ||
        s.includes("sbatch") ||
        s.includes("drain") ||
        s.includes("xid") ||
        s.includes("chaos") ||
        s.includes("requeue") ||
        s.includes("allreduce")
      ) {
        return {
          presetId: "slurm-requeue",
          traceScenarioId: "m7-slurm-drain-requeue",
          label: "Slurm Drain & Requeue",
          description: "srun 2 โหนด (c1/c2) + Xid 79 Drain & exit 143",
        };
      }
      if (
        s.includes("kueue") ||
        s.includes("cohort") ||
        s.includes("borrow") ||
        s.includes("preempt") ||
        s.includes("goodput") ||
        s.includes("young") ||
        s.includes("daly") ||
        s.includes("optimization") ||
        s.includes("deadlock")
      ) {
        return {
          presetId: "kueue-preempt",
          traceScenarioId: "m7-kueue-borrow-preempt",
          label: "Kueue Preempt (143)",
          description: "Cohort Borrowing 6/6 & SIGTERM os.replace() exit 143",
        };
      }
      return null;

    default:
      return null;
  }
}
