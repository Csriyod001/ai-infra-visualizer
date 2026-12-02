import { calculateRamBudget, MACHINE_PROFILES } from "./m0RamBudget";
import { COLD_START_COMPARISON } from "./m1Queue";
import { MODEL_CATALOG, calculateVramSizing } from "./vram";
import type { SimulationSession, TraceSandboxConfig, TraceScenarioMeta } from "./traceSchema";

const GUARDRAIL_10_M0 =
  "SPEC Guardrail #10: ตัวเลข Mock vLLM (<80MB/Pod, boot ~9s) ใช้จำลองสถาปัตยกรรม Local 85% เท่านั้น ไม่ใช่ SLA ของ Production Cloud GPU (L4 ~35-75s)";

export const M0_SCENARIOS: TraceScenarioMeta[] = [
  {
    id: "m0-16gb-safe",
    chapterId: "m0",
    label: "1. 16GB Safe (Mock 6.36 GB)",
    description: "เครื่อง 16GB รัน Kind + Stack + Mock vLLM 2 Pods ใช้ RAM รวม 6.36 GB (เหลือ 9.64 GB)",
  },
  {
    id: "m0-16gb-oom-trap",
    chapterId: "m0",
    label: "2. 16GB OOM Trap (2× 1.5B = 25.2 GB)",
    description: "รัน vllm-cpu 1.5B 2 Pods บนเครื่อง 16GB → ใช้ RAM 25.2 GB เกิด OOM Freeze ทันที",
  },
  {
    id: "m0-wsl2-rtx4050",
    chapterId: "m0",
    label: "3. WSL2 + RTX 4050 (6GB) vs Cloud L4",
    description: "กลยุทธ์ Hybrid 85/15: Dev บน RTX 4050 (Qwen 3B AWQ + eager) vs Cloud L4 ($0.85/hr)",
  },
  {
    id: "m0-hf-home-mount",
    chapterId: "m0",
    label: "4. HF_HOME Host → Container Mount",
    description: "Mount /tmp/ai-infra-hf-cache → /cache/huggingface ลด Cold-Start 227.3s → 9.19s (24.7×)",
  },
];

export function buildM0TraceSession(
  scenarioId: string,
  sandbox?: TraceSandboxConfig,
): SimulationSession {
  switch (scenarioId) {
    case "m0-16gb-oom-trap": {
      const vllm15b = sandbox?.vllmCpu15bPods ?? 2;
      const mockPods = sandbox?.mockVllmPods ?? 0;
      const oom = calculateRamBudget({
        profile: "16gb",
        includeStack: true,
        vllmCpu05bPods: 0,
        vllmCpu15bPods: vllm15b,
        mockVllmPods: mockPods,
      });
      const safeFallback = calculateRamBudget({
        profile: "16gb",
        includeStack: true,
        vllmCpu05bPods: 0,
        vllmCpu15bPods: 0,
        mockVllmPods: 2,
      });
      const isOom = oom.status === "oom";
      return {
        sessionId: "m0-16gb-oom-trap",
        chapterId: "m0",
        scenarioId,
        scenarioTitle: "16GB OOM Trap (2× vllm-cpu 1.5B = 25.2 GB)",
        scenarioSubtitle: "สาเหตุที่เครื่อง 16GB ค้างเมื่อรัน 1.5B หลาย Pods และวิธีแก้ด้วย Mock Server",
        modeNote: GUARDRAIL_10_M0,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m0-oom-01",
            label: `Host RAM Budget (${oom.limitRamGb} GB)`,
            fromNode: "host",
            toNode: "cache",
            status: "ok",
            pdu: {
              protocol: "Linux / WSL2 Memory",
              before: { limitRamGb: oom.limitRamGb, osKindGb: oom.osKindGb, stackGb: oom.stackGb },
              after: { baseUsedGb: oom.osKindGb + oom.stackGb, remainingGb: oom.limitRamGb - (oom.osKindGb + oom.stackGb) },
              changedKeys: ["baseUsedGb", "remainingGb"],
            },
            graphPatch: {
              nodeMetrics: {
                host: { health: "healthy", badgeText: `${oom.limitRamGb} GB HOST` },
                cache: { health: "healthy", badgeText: "HF_HOME RW" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/00-onboarding-and-setup.md",
              symbol: "calculateRamBudget",
            },
            narrationTh: `เครื่อง Host 16 GB หลังเปิด OS+Kind (${oom.osKindGb} GB) และ Platform Stack (${oom.stackGb} GB) เหลือพื้นที่ให้ Workload เพียง ${(oom.limitRamGb - oom.osKindGb - oom.stackGb).toFixed(2)} GB`,
          },
          {
            step: 1,
            tMs: 45,
            plane: "data",
            packetId: "pkt-m0-oom-02",
            label: isOom ? `OOM ${oom.totalRamGb} GB!` : `RAM ${oom.totalRamGb} GB`,
            fromNode: "cache",
            toNode: "kind",
            status: isOom ? "error" : oom.status === "tight" ? "failover" : "ok",
            pdu: {
              protocol: "Kind Containerd cgroup",
              before: { vllmCpu15bPods: vllm15b, mockVllmPods: mockPods },
              after: {
                totalRamGb: oom.totalRamGb,
                limitRamGb: oom.limitRamGb,
                headroomGb: oom.headroomGb,
                status: oom.status,
              },
              changedKeys: ["totalRamGb", "headroomGb", "status"],
            },
            graphPatch: {
              nodeMetrics: {
                host: { health: isOom ? "critical" : "healthy", badgeText: isOom ? "OOM FREEZE" : `${oom.totalRamGb} GB` },
                kind: { health: isOom ? "critical" : "healthy", badgeText: `${oom.totalRamGb} / ${oom.limitRamGb} GB` },
              },
            },
            codeRef: {
              file: "../handbook/scripts/check-env.sh",
              symbol: "vllm-cpu-1.5b-oom",
            },
            narrationTh: isOom
              ? `OOM Freeze! รัน vllm-cpu 1.5B จำนวน ${vllm15b} Pods (${oom.vllm15bGb} GB) รวมทั้งเครื่อง ${oom.totalRamGb} GB เกินขีดจำกัด ${oom.limitRamGb} GB → Linux OOM Killer ฆ่าโปรเซส/เครื่องค้าง`
              : `ใช้ RAM รวม ${oom.totalRamGb} / ${oom.limitRamGb} GB (สถานะ ${oom.status.toUpperCase()})`,
          },
          {
            step: 2,
            tMs: 90,
            plane: "control",
            packetId: "pkt-m0-oom-03",
            label: `Fallback Mock (${safeFallback.totalRamGb} GB)`,
            fromNode: "kind",
            toNode: "l4",
            status: "ok",
            pdu: {
              protocol: "Hybrid 85/15 Mitigation",
              before: { vllmCpu15bPods: vllm15b, totalRamGb: oom.totalRamGb },
              after: {
                mockVllmPods: 2,
                mockGb: safeFallback.mockGb,
                totalRamGb: safeFallback.totalRamGb,
                status: safeFallback.status,
              },
              changedKeys: ["mockVllmPods", "totalRamGb", "status"],
            },
            graphPatch: {
              nodeMetrics: {
                kind: { health: "healthy", badgeText: `MOCK ${safeFallback.totalRamGb} GB` },
                l4: { health: "healthy", badgeText: "GPU BENCH 15%" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/00-onboarding-and-setup.md",
              symbol: "mock_vllm_server",
            },
            narrationTh: `ทางรอดบนเครื่อง 16GB: ใช้ mock_vllm_server (<80MB/Pod) 2 Pods ใช้ RAM รวมเพียง ${safeFallback.totalRamGb} GB (SAFE) แล้วค่อยย้ายงาน Real GPU Benchmark ไป Cloud L4`,
          },
        ],
      };
    }

    case "m0-wsl2-rtx4050": {
      const ram = calculateRamBudget({
        profile: "32gb-rtx4050",
        includeStack: true,
        vllmCpu05bPods: 0,
        vllmCpu15bPods: sandbox?.vllmCpu15bPods ?? 0,
        mockVllmPods: sandbox?.mockVllmPods ?? 2,
      });
      const rtxVram = calculateVramSizing(MODEL_CATALOG["Qwen/Qwen2.5-3B-Instruct"], {
        weightPrecision: "int4_awq",
        kvPrecision: "fp8",
        seqLen: 2048,
        concurrentSeqs: 8,
        gpuVramGib: 6,
        gpuMemoryUtilization: 0.85,
        numReplicas: 1,
        enforceEager: true,
      });
      const l4Vram = calculateVramSizing(MODEL_CATALOG["Qwen/Qwen2.5-7B-Instruct"], {
        weightPrecision: "int4_awq",
        kvPrecision: "fp16",
        seqLen: 4096,
        concurrentSeqs: 32,
        gpuVramGib: 22.5,
        gpuMemoryUtilization: 0.92,
        numReplicas: 1,
        enforceEager: false,
      });
      const l4Prof = MACHINE_PROFILES["cloud-l4"];

      return {
        sessionId: "m0-wsl2-rtx4050",
        chapterId: "m0",
        scenarioId,
        scenarioTitle: "WSL2 32GB + RTX 4050 (6GB) Hybrid 85/15 vs Cloud L4",
        scenarioSubtitle: "ทดสอบ CUDA + --enforce-eager บน 6GB Local แล้ว Burst ขึ้น L4 24GB ($0.85/hr)",
        modeNote: GUARDRAIL_10_M0,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m0-rtx-01",
            label: `WSL2 ${ram.totalRamGb}/${ram.limitRamGb} GB`,
            fromNode: "host",
            toNode: "cache",
            status: "ok",
            pdu: {
              protocol: "WSL2 32GB + NVIDIA Container Toolkit",
              before: { profile: "32gb-rtx4050", vramGb: 6 },
              after: { totalRamGb: ram.totalRamGb, headroomGb: ram.headroomGb, status: ram.status },
              changedKeys: ["totalRamGb", "headroomGb"],
            },
            graphPatch: {
              nodeMetrics: {
                host: { health: "healthy", badgeText: "32GB + RTX4050" },
                cache: { health: "healthy", badgeText: "HF_HOME SYNC" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/00-onboarding-and-setup.md",
              symbol: "MACHINE_PROFILES",
            },
            narrationTh: `เครื่อง WSL2 32GB มี RAM เหลือเฟือ (${ram.totalRamGb}/${ram.limitRamGb} GB) พร้อม RTX 4050 6GB VRAM และแชร์ HF_HOME เข้า Kind`,
          },
          {
            step: 1,
            tMs: 35,
            plane: "data",
            packetId: "pkt-m0-rtx-02",
            label: `RTX 4050 (${rtxVram.totalVramGib}/5.1 GiB)`,
            fromNode: "cache",
            toNode: "kind",
            status: "ok",
            pdu: {
              protocol: "vLLM CUDA (--enforce-eager)",
              before: { model: "Qwen2.5-3B-Instruct", precision: "int4_awq", kv: "fp8" },
              after: {
                weightsGib: rtxVram.weightsGib,
                overheadGib: rtxVram.overheadGib,
                totalVramGib: rtxVram.totalVramGib,
                fitsGpu: rtxVram.fitsGpu,
                maxConcurrent: rtxVram.maxConcurrentSeqsOnGpu,
              },
              changedKeys: ["totalVramGib", "fitsGpu", "maxConcurrent"],
            },
            graphPatch: {
              nodeMetrics: {
                kind: { health: "healthy", badgeText: `FITS 6GiB (C=${rtxVram.maxConcurrentSeqsOnGpu})` },
              },
            },
            codeRef: {
              file: "../handbook/labs/m2-k8s-gpu/vram_calculator.py",
              symbol: "calculate_vram_sizing",
            },
            narrationTh: `บน RTX 4050 6.00 GiB ใช้ Qwen2.5-3B AWQ + FP8 KV + --enforce-eager ใช้ VRAM ${rtxVram.totalVramGib} GiB (FITS GPU, Max C=${rtxVram.maxConcurrentSeqsOnGpu})`,
          },
          {
            step: 2,
            tMs: 70,
            plane: "control",
            packetId: "pkt-m0-rtx-03",
            label: `Cloud L4 $${l4Prof.hourlyUsd}/hr`,
            fromNode: "kind",
            toNode: "l4",
            status: "scaling",
            pdu: {
              protocol: "OpenTofu Ephemeral L4 (<=180m TTL)",
              before: { target: "Cloud L4 24GB", hourlyUsd: l4Prof.hourlyUsd },
              after: {
                model: "Qwen2.5-7B-Instruct AWQ",
                totalVramGib: l4Vram.totalVramGib,
                maxConcurrent: l4Vram.maxConcurrentSeqsOnGpu,
                guardrail: "auto-terminate <= 180m + tofu destroy",
              },
              changedKeys: ["totalVramGib", "maxConcurrent"],
            },
            graphPatch: {
              nodeMetrics: {
                l4: { health: "healthy", badgeText: `L4 C=${l4Vram.maxConcurrentSeqsOnGpu}` },
              },
            },
            codeRef: {
              file: "../handbook/chapters/00-onboarding-and-setup.md",
              symbol: "hybrid-85-15",
            },
            narrationTh: `15% Cloud Burst: รัน Qwen2.5-7B AWQ บน Cloud L4 24GB ($${l4Prof.hourlyUsd}/hr, Max C=${l4Vram.maxConcurrentSeqsOnGpu}) พร้อม TTL <= 180 นาที และรัน tofu destroy หลังจบ`,
          },
        ],
      };
    }

    case "m0-hf-home-mount": {
      return {
        sessionId: "m0-hf-home-mount",
        chapterId: "m0",
        scenarioId,
        scenarioTitle: "HF_HOME Host → Container Mount Flow",
        scenarioSubtitle: "แชร์ /tmp/ai-infra-hf-cache จาก Host เข้า Kind เพื่อไม่ต้องโหลดซ้ำ",
        modeNote: GUARDRAIL_10_M0,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m0-hf-01",
            label: "Host Cache Dir",
            fromNode: "host",
            toNode: "cache",
            status: "ok",
            pdu: {
              protocol: "Host Filesystem",
              before: { bakedImageColdStartSec: COLD_START_COMPARISON.bakedSec },
              after: { hostPath: "/tmp/ai-infra-hf-cache", rwMount: true },
              changedKeys: ["hostPath", "rwMount"],
            },
            graphPatch: {
              nodeMetrics: {
                host: { health: "healthy", badgeText: "HOST DIR READY" },
                cache: { health: "healthy", badgeText: "HF_HOME CACHE" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/00-onboarding-and-setup.md",
              symbol: "HF_HOME",
            },
            narrationTh: `Host เตรียมไดเรกทอรี /tmp/ai-infra-hf-cache (แทนการ Bake ไฟล์โมเดลไว้ใน Image ที่ทำให้บูตช้า ${COLD_START_COMPARISON.bakedSec}s)`,
          },
          {
            step: 1,
            tMs: 18,
            plane: "data",
            packetId: "pkt-m0-hf-02",
            label: `Mount → Kind (${COLD_START_COMPARISON.sharedPvcSec}s)`,
            fromNode: "cache",
            toNode: "kind",
            status: "cached",
            pdu: {
              protocol: "Kind extraMounts → PVC /cache/huggingface",
              before: { coldStartSec: COLD_START_COMPARISON.bakedSec },
              after: {
                containerMount: "/cache/huggingface",
                HF_HOME: "/cache/huggingface",
                coldStartSec: COLD_START_COMPARISON.sharedPvcSec,
                speedup: `${COLD_START_COMPARISON.speedup}x`,
              },
              changedKeys: ["HF_HOME", "coldStartSec", "speedup"],
            },
            graphPatch: {
              nodeMetrics: {
                kind: { health: "healthy", latencyMs: 9, badgeText: `${COLD_START_COMPARISON.speedup}x FASTER` },
              },
            },
            codeRef: {
              file: "../handbook/chapters/01-foundations-containers-iac.md",
              symbol: "hf-model-cache-pvc",
            },
            narrationTh: `Kind extraMounts ผูก HF_HOME=/cache/huggingface เข้ากับ Pod แบบ Read-Write → ลดเวลา Cold-Start จาก ${COLD_START_COMPARISON.bakedSec}s เหลือ ${COLD_START_COMPARISON.sharedPvcSec}s (${COLD_START_COMPARISON.speedup}×)`,
          },
          {
            step: 2,
            tMs: 40,
            plane: "telemetry",
            packetId: "pkt-m0-hf-03",
            label: "Revision Pinning",
            fromNode: "cache",
            toNode: "l4",
            status: "ok",
            pdu: {
              protocol: "HuggingFace Hub Snapshot",
              before: { revision: "main (mutable)" },
              after: { revision: "pinned-commit-sha", offlineModeReady: true },
              changedKeys: ["revision", "offlineModeReady"],
            },
            graphPatch: {
              nodeMetrics: {
                l4: { health: "healthy", badgeText: "SHA PINNED" },
              },
            },
            codeRef: {
              file: "../handbook/SPEC_AND_STYLE_GUIDE.md",
              symbol: "guardrail-11",
            },
            narrationTh: "SPEC Guardrail #11: Pin model revision SHA ทุกครั้งเพื่อให้ Cloud L4 PVC และ Local Cache ใช้ weight เวอร์ชันเดียวกัน 100%",
          },
        ],
      };
    }

    case "m0-16gb-safe":
    default: {
      const vllm15b = sandbox?.vllmCpu15bPods ?? 0;
      const mockPods = sandbox?.mockVllmPods ?? 2;
      const safe = calculateRamBudget({
        profile: "16gb",
        includeStack: true,
        vllmCpu05bPods: 0,
        vllmCpu15bPods: vllm15b,
        mockVllmPods: mockPods,
      });
      const isOom = safe.status === "oom";
      return {
        sessionId: "m0-16gb-safe",
        chapterId: "m0",
        scenarioId: "m0-16gb-safe",
        scenarioTitle: "16GB Safe Budget (Mock vLLM Stack = 6.36 GB)",
        scenarioSubtitle: "รัน Kind + Platform Stack + Mock vLLM (<80MB/Pod) บนเครื่อง 16GB ได้อย่างปลอดภัย",
        modeNote: GUARDRAIL_10_M0,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m0-safe-01",
            label: `Host (${safe.limitRamGb} GB)`,
            fromNode: "host",
            toNode: "cache",
            status: "ok",
            pdu: {
              protocol: "16GB RAM Budget",
              before: { osKindGb: safe.osKindGb, stackGb: safe.stackGb },
              after: { baseGb: safe.osKindGb + safe.stackGb, hfHome: "/tmp/ai-infra-hf-cache" },
              changedKeys: ["baseGb"],
            },
            graphPatch: {
              nodeMetrics: {
                host: { health: "healthy", badgeText: `${safe.limitRamGb} GB SAFE` },
                cache: { health: "healthy", badgeText: "HF_HOME READY" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/00-onboarding-and-setup.md",
              symbol: "calculateRamBudget",
            },
            narrationTh: `Host 16 GB จอง OS+Kind (${safe.osKindGb} GB) และ Platform Stack (${safe.stackGb} GB) พร้อมแชร์ HF_HOME`,
          },
          {
            step: 1,
            tMs: 25,
            plane: "data",
            packetId: "pkt-m0-safe-02",
            label: `${safe.totalRamGb} GB (${safe.status.toUpperCase()})`,
            fromNode: "cache",
            toNode: "kind",
            status: isOom ? "error" : safe.status === "tight" ? "failover" : "ok",
            pdu: {
              protocol: "Kind + Mock vLLM Pods",
              before: { mockVllmPods: mockPods, vllmCpu15bPods: vllm15b },
              after: {
                mockGb: safe.mockGb,
                totalRamGb: safe.totalRamGb,
                headroomGb: safe.headroomGb,
                status: safe.status,
              },
              changedKeys: ["totalRamGb", "headroomGb", "status"],
            },
            graphPatch: {
              nodeMetrics: {
                kind: {
                  health: isOom ? "critical" : safe.status === "tight" ? "degraded" : "healthy",
                  badgeText: `${safe.totalRamGb} GB · ${safe.status.toUpperCase()}`,
                },
              },
            },
            codeRef: {
              file: "../handbook/scripts/check-env.sh",
              symbol: "mock_vllm_server",
            },
            narrationTh: isOom
              ? `คำเตือน: ปรับค่า Sandbox จนใช้ RAM ${safe.totalRamGb} GB เกิน ${safe.limitRamGb} GB (OOM Freeze)!`
              : `Kind รัน Mock vLLM ${mockPods} Pods (${safe.mockGb} GB) รวมทั้งเครื่อง ${safe.totalRamGb} GB — เหลือ Headroom ${safe.headroomGb} GB (SAFE)`,
          },
        ],
      };
    }
  }
}
