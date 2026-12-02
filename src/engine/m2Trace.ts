import { MODEL_CATALOG, calculateVramSizing } from "./vram";
import type { SimulationSession, TraceSandboxConfig, TraceScenarioMeta } from "./traceSchema";

const GUARDRAIL_10_M2 =
  "SPEC Guardrail #10: ตัวเลข Time-Slicing & Pod boot บน Local Kind/fake-gpu ใช้จำลองพฤติกรรม K8s เท่านั้น — Production L4 PVC ใช้เวลาบูต ~35-75s";

export const M2_SCENARIOS: TraceScenarioMeta[] = [
  {
    id: "m2-3tier-probes",
    chapterId: "m2",
    label: "1. 3-Tier Probes vs ลบ startupProbe (CrashLoopBackOff)",
    description: "startupProbe ป้องกัน livenessProbe ฆ่า Pod ระหว่างโหลด weights (vs CrashLoopBackOff)",
  },
  {
    id: "m2-sigterm-prestop",
    chapterId: "m2",
    label: "2. SIGTERM + preStop sleep 5 vs EndpointSlice Race (502)",
    description: "preStop 5s รอให้ kube-proxy/EndpointSlice ถอด IP ก่อนปิด Server ลด 502 จาก 4.8% → 0.0%",
  },
  {
    id: "m2-zero-spare-deadlock",
    chapterId: "m2",
    label: "3. Zero-Spare-GPU maxSurge:1 Deadlock vs maxSurge:0",
    description: "เครื่องมี 1 GPU: maxSurge:1 ทำ RollingUpdate ค้าง Pending (ต้องใช้ maxSurge:0, maxUnavailable:1)",
  },
  {
    id: "m2-timeslicing-eager",
    chapterId: "m2",
    label: "4. 4× Time-Slicing เปิด/ปิด --enforce-eager",
    description: "ปิด CUDA Graph ด้วย --enforce-eager ประหยัด VRAM ~1.5 GiB/Pod (2.2 GiB → 0.7 GiB)",
  },
  {
    id: "m2-priority-preemption",
    chapterId: "m2",
    label: "5. PriorityClass Preemption (Realtime +100 vs Batch -10)",
    description: "Scheduler เตะ Batch Pod (-10) ออกจาก GPU เพื่อให้ Realtime Pod (+100) รันได้ทันที",
  },
];

export function buildM2TraceSession(
  scenarioId: string,
  sandbox?: TraceSandboxConfig,
): SimulationSession {
  switch (scenarioId) {
    case "m2-sigterm-prestop": {
      return {
        sessionId: "m2-sigterm-prestop",
        chapterId: "m2",
        scenarioId,
        scenarioTitle: "SIGTERM + preStop sleep 5 vs EndpointSlice Race (502)",
        scenarioSubtitle: "ป้องกัน HTTP 502 Bad Gateway ระหว่าง RollingUpdate หรือ Scale-Down",
        modeNote: GUARDRAIL_10_M2,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m2-sig-01",
            label: "Race Without preStop (502)",
            fromNode: "ready",
            toNode: "live",
            status: "error",
            pdu: {
              protocol: "Kubelet Termination (No preStop)",
              before: { endpointSliceUpdated: false, serverListening: true },
              after: { sigtermImmediate: true, http502RatePct: 4.8 },
              changedKeys: ["sigtermImmediate", "http502RatePct"],
            },
            graphPatch: {
              nodeMetrics: {
                ready: { health: "degraded", badgeText: "RACE 4.8% 502" },
                live: { health: "critical", badgeText: "SIGTERM EARLY" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/02-kubernetes-gpu-orchestration.md",
              symbol: "preStop",
            },
            narrationTh: "ถ้าไม่มี preStop: Kubelet ส่ง SIGTERM ทันทีพร้อมๆ กับลบ IP ใน EndpointSlice → ทราฟฟิกที่ยังค้างอยู่ใน kube-proxy ชน Socket ปิด เกิด HTTP 502 ถึง 4.8%",
          },
          {
            step: 1,
            tMs: 5000,
            plane: "control",
            packetId: "pkt-m2-sig-02",
            label: "preStop sleep 5 → 0.0% 502",
            fromNode: "startup",
            toNode: "ready",
            status: "ok",
            pdu: {
              protocol: "lifecycle.preStop: [sleep, 5]",
              before: { terminationGracePeriodSeconds: 30, preStopSec: 5 },
              after: { endpointSliceDrained: true, inFlightCompleted: true, http502RatePct: 0.0 },
              changedKeys: ["endpointSliceDrained", "http502RatePct"],
            },
            graphPatch: {
              nodeMetrics: {
                startup: { health: "healthy", badgeText: "PRESTOP 5s" },
                ready: { health: "healthy", badgeText: "0.0% 502" },
                live: { health: "healthy", badgeText: "GRACEFUL EXIT" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m2-k8s-gpu/charts/ai-inference-service/templates/deployment.yaml",
              symbol: "preStop",
            },
            narrationTh: "ใส่ preStop sleep 5: Pod หยุดรับงานใหม่และรอ 5 วินาทีให้ EndpointSlice อัปเดตครบทุก Node ก่อนส่ง SIGTERM → ลด 502 เหลือ 0.0%",
          },
        ],
      };
    }

    case "m2-zero-spare-deadlock": {
      const maxSurge = sandbox?.maxSurge ?? 1;
      const isDeadlock = maxSurge === 1;
      return {
        sessionId: "m2-zero-spare-deadlock",
        chapterId: "m2",
        scenarioId,
        scenarioTitle: "Zero-Spare-GPU RollingUpdate: maxSurge:1 Deadlock vs maxSurge:0",
        scenarioSubtitle: "โหนดที่มี GPU 1 ใบไม่สามารถสร้าง Pod ใหม่ก่อนลบ Pod เก่าได้",
        modeNote: GUARDRAIL_10_M2,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m2-surge-01",
            label: isDeadlock ? "maxSurge: 1 Deadlock" : "maxSurge: 0 Strategy",
            fromNode: "startup",
            toNode: "gpu",
            status: isDeadlock ? "error" : "ok",
            pdu: {
              protocol: "K8s Deployment RollingUpdate",
              before: { nodeGpus: 1, oldPodHoldingGpu: 1 },
              after: {
                maxSurge,
                maxUnavailable: isDeadlock ? 0 : 1,
                newPodState: isDeadlock ? "Pending (Insufficient nvidia.com/gpu)" : "Old Pod Terminating → New Pod Scheduled",
              },
              changedKeys: ["maxSurge", "newPodState"],
            },
            graphPatch: {
              nodeMetrics: {
                gpu: {
                  health: isDeadlock ? "critical" : "healthy",
                  badgeText: isDeadlock ? "PENDING DEADLOCK" : "MAXSURGE 0 OK",
                },
              },
            },
            codeRef: {
              file: "../handbook/labs/m2-k8s-gpu/charts/ai-inference-service/values.yaml",
              symbol: "maxSurge",
            },
            narrationTh: isDeadlock
              ? "maxSurge: 1 พยายามสร้าง Pod ใหม่ขณะ Pod เก่ายังยึด GPU 1/1 ใบ → Pod ใหม่ติด Pending (Insufficient nvidia.com/gpu) ค้าง Deadlock!"
              : "ตั้ง maxSurge: 0, maxUnavailable: 1 → ลบ Pod เก่าคืน GPU ก่อนสร้าง Pod ใหม่ Rollout สำเร็จทันที",
          },
          {
            step: 1,
            tMs: 40,
            plane: "control",
            packetId: "pkt-m2-surge-02",
            label: "Fix: maxSurge: 0, maxUnavailable: 1",
            fromNode: "ready",
            toNode: "gpu",
            status: "ok",
            pdu: {
              protocol: "Helm Rollout Strategy",
              before: { maxSurge: 1, maxUnavailable: 0 },
              after: { maxSurge: 0, maxUnavailable: 1, rolloutStatus: "Complete" },
              changedKeys: ["maxSurge", "maxUnavailable", "rolloutStatus"],
            },
            graphPatch: {
              nodeMetrics: {
                ready: { health: "healthy", badgeText: "ROLLOUT DONE" },
                gpu: { health: "healthy", badgeText: "1/1 GPU CLEAN" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/02-kubernetes-gpu-orchestration.md",
              symbol: "zero-spare-gpu",
            },
            narrationTh: "เมื่อเปลี่ยนเป็น maxSurge: 0, maxUnavailable: 1 บน Single-GPU Node จึงไม่เกิด Resource Deadlock ระหว่างอัปเกรด",
          },
        ],
      };
    }

    case "m2-timeslicing-eager": {
      const numReplicas = sandbox?.numReplicas ?? 4;
      const enforceEager = sandbox?.enforceEager ?? false;
      const spec = MODEL_CATALOG["Qwen/Qwen2.5-0.5B-Instruct"];
      const eagerOff = calculateVramSizing(spec, {
        weightPrecision: "bf16",
        kvPrecision: "fp16",
        seqLen: 2048,
        concurrentSeqs: 8,
        gpuVramGib: 22.5,
        gpuMemoryUtilization: 0.8,
        numReplicas,
        enforceEager: false,
      });
      const current = calculateVramSizing(spec, {
        weightPrecision: "bf16",
        kvPrecision: "fp16",
        seqLen: 2048,
        concurrentSeqs: 8,
        gpuVramGib: 22.5,
        gpuMemoryUtilization: 0.8,
        numReplicas,
        enforceEager,
      });
      const savedGib = Math.round((eagerOff.overheadGib - current.overheadGib) * 100) / 100;

      return {
        sessionId: "m2-timeslicing-eager",
        chapterId: "m2",
        scenarioId,
        scenarioTitle: `${numReplicas}× Time-Slicing: เปิด/ปิด --enforce-eager`,
        scenarioSubtitle: "CUDA Graph tax 2.20 GiB/Pod vs --enforce-eager 0.70 GiB/Pod (ประหยัด 1.50 GiB/Pod)",
        modeNote: `${GUARDRAIL_10_M2} · Guardrail #4: fake-gpu-operator ≠ NVIDIA Time-Slicing ConfigMap`,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-m2-ts-01",
            label: `${numReplicas}× Replicas (eager=${String(enforceEager)})`,
            fromNode: "ready",
            toNode: "gpu",
            status: current.fitsGpu ? "ok" : "error",
            pdu: {
              protocol: "vram_calculator.py · Time-Slicing (Pure Binary GiB)",
              before: { numReplicas, enforceEager, model: "Qwen2.5-0.5B BF16 @ u=0.80" },
              after: {
                weightsGib: current.weightsGib,
                overheadGib: current.overheadGib,
                kvCacheGib: current.kvCacheGib,
                totalVramGib: current.totalVramGib,
                maxConcurrentPerReplica: current.maxConcurrentPerReplica,
                maxConcurrentSeqsOnGpu: current.maxConcurrentSeqsOnGpu,
                fitsGpu: current.fitsGpu,
                savedGib,
              },
              changedKeys: ["overheadGib", "totalVramGib", "fitsGpu"],
            },
            graphPatch: {
              nodeMetrics: {
                gpu: {
                  health: current.fitsGpu ? "healthy" : "critical",
                  badgeText: `${current.totalVramGib} GiB · ${current.fitsGpu ? "FITS" : "OOM"}`,
                },
              },
            },
            codeRef: {
              file: "../handbook/labs/m2-k8s-gpu/vram_calculator.py",
              symbol: "calculate_vram_sizing",
            },
            narrationTh: enforceEager
              ? `เปิด --enforce-eager บน ${numReplicas} Replicas: overhead ลดจาก ${eagerOff.overheadGib} GiB เหลือ ${current.overheadGib} GiB (ประหยัด ${savedGib} GiB) รวมใช้ ${current.totalVramGib} GiB (Max C=${current.maxConcurrentPerReplica}/rep, ${current.maxConcurrentSeqsOnGpu} total) — ${current.fitsGpu ? "FITS GPU" : "OOM"}`
              : `ปิด --enforce-eager บน ${numReplicas} Replicas: เสีย CUDA Graph overhead ถึง ${current.overheadGib} GiB (2.20 GiB/Pod) รวมใช้ ${current.totalVramGib} GiB`,
          },
          {
            step: 1,
            tMs: 30,
            plane: "control",
            packetId: "pkt-m2-ts-02",
            label: "Guardrail #4: Time-Slicing != MIG",
            fromNode: "gpu",
            toNode: "live",
            status: "ok",
            pdu: {
              protocol: "NVIDIA Device Plugin ConfigMap",
              before: { localFakeGpuOperator: "Kind mock only" },
              after: {
                nvidiaTimeSlicing: "Shared memory, no hardware fault isolation",
                migAlternative: "Hardware SM+VRAM isolation (A100/H100)",
              },
              changedKeys: ["nvidiaTimeSlicing"],
            },
            graphPatch: {
              nodeMetrics: {
                live: { health: "healthy", badgeText: "GUARDRAIL #4" },
              },
            },
            codeRef: {
              file: "../handbook/SPEC_AND_STYLE_GUIDE.md",
              symbol: "guardrail-4",
            },
            narrationTh: "SPEC Guardrail #4: fake-gpu-operator ใน Kind ไม่ใช่ NVIDIA Time-Slicing ConfigMap จริง และ Time-Slicing แชร์ VRAM ร่วมกันโดยไม่มี Fault Isolation แบบ MIG",
          },
        ],
      };
    }

    case "m2-priority-preemption": {
      return {
        sessionId: "m2-priority-preemption",
        chapterId: "m2",
        scenarioId,
        scenarioTitle: "PriorityClass Preemption (Realtime +100 vs Batch -10)",
        scenarioSubtitle: "kube-scheduler เตะ Batch Pod เพื่อคืน GPU ให้ Realtime Pod",
        modeNote: GUARDRAIL_10_M2,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m2-prio-01",
            label: "GPU 100% Occupied by Batch",
            fromNode: "ready",
            toNode: "gpu",
            status: "ok",
            pdu: {
              protocol: "kube-scheduler",
              before: { freeGpus: 1 },
              after: { running: "batch-pod (Priority -10)", freeGpus: 0 },
              changedKeys: ["running", "freeGpus"],
            },
            graphPatch: {
              nodeMetrics: {
                gpu: { health: "degraded", badgeText: "BATCH -10 BUSY" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/02-kubernetes-gpu-orchestration.md",
              symbol: "PriorityClass",
            },
            narrationTh: "Batch Pod (PriorityClass value: -10) กำลังใช้งาน GPU เต็มใบ (freeGpus = 0)",
          },
          {
            step: 1,
            tMs: 35,
            plane: "control",
            packetId: "pkt-m2-prio-02",
            label: "Preempt Batch → Schedule Realtime",
            fromNode: "gpu",
            toNode: "realtime-pod",
            status: "failover",
            pdu: {
              protocol: "K8s Preemption",
              before: { batchPod: "Running (-10)", realtimePod: "Pending (+100)" },
              after: { batchPod: "Evicted (Preempted)", realtimePod: "Bound to GPU (+100)" },
              changedKeys: ["batchPod", "realtimePod"],
            },
            graphPatch: {
              spawnNodes: [
                {
                  id: "batch-pod",
                  x: 20,
                  y: 185,
                  data: {
                    label: "batch-pod",
                    role: "PriorityClass: -10 (Preempted)",
                    guardrail: "Evicted cleanly when Realtime arrives",
                    tone: "rose",
                    specs: { Priority: "-10", State: "Preempted" },
                    metrics: { health: "critical", badgeText: "EVICTED" },
                  },
                },
                {
                  id: "realtime-pod",
                  x: 360,
                  y: 185,
                  data: {
                    label: "realtime-pod",
                    role: "PriorityClass: +100 (Protected)",
                    guardrail: "PreemptionPolicy: PreemptLowerPriority",
                    tone: "emerald",
                    specs: { Priority: "+100", State: "Running" },
                    metrics: { health: "healthy", badgeText: "GPU BOUND" },
                  },
                },
              ],
              spawnEdges: [
                { id: "m2-prio-e1", source: "gpu", target: "batch-pod", dashed: true },
                { id: "m2-prio-e2", source: "gpu", target: "realtime-pod" },
              ],
              nodeMetrics: {
                gpu: { health: "healthy", badgeText: "REALTIME +100" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m6-capstone-siamshield/k8s/siamshield-platform.yaml",
              symbol: "PriorityClass",
            },
            narrationTh: "เมื่อ realtime-pod (+100) เข้ามาและ GPU ไม่พอ kube-scheduler สั่ง Evict batch-pod (-10) แล้วผูก GPU ให้ realtime-pod ทันที",
          },
        ],
      };
    }

    case "m2-3tier-probes":
    default: {
      return {
        sessionId: "m2-3tier-probes",
        chapterId: "m2",
        scenarioId: "m2-3tier-probes",
        scenarioTitle: "3-Tier Probes (startup → readiness → liveness) vs ลบ startupProbe",
        scenarioSubtitle: "เหตุใด vLLM ต้องมี startupProbe ครอบคลุมช่วงโหลด Weight (35-75s บน Cloud PVC)",
        modeNote: GUARDRAIL_10_M2,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m2-p-01",
            label: "startupProbe Active (Loading)",
            fromNode: "startup",
            toNode: "ready",
            status: "ok",
            pdu: {
              protocol: "Kubelet startupProbe",
              before: { livenessProbeEnabled: false, weightLoading: true },
              after: { probePath: "/readyz", failureThreshold: 30, periodSeconds: 5 },
              changedKeys: ["probePath", "failureThreshold"],
            },
            graphPatch: {
              nodeMetrics: {
                startup: { health: "healthy", badgeText: "HOLDING LIVENESS" },
                ready: { health: "degraded", badgeText: "503 LOADING" },
                live: { health: "healthy", badgeText: "PAUSED" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m2-k8s-gpu/charts/ai-inference-service/templates/deployment.yaml",
              symbol: "startupProbe",
            },
            narrationTh: "Step 1: startupProbe ระงับ livenessProbe ชั่วคราวระหว่างโหลดโมเดลเข้า VRAM ทำให้ Pod ไม่โดนฆ่ากลางทาง",
          },
          {
            step: 1,
            tMs: 45,
            plane: "control",
            packetId: "pkt-m2-p-02",
            label: "readinessProbe 200 → EndpointSlice",
            fromNode: "ready",
            toNode: "live",
            status: "ok",
            pdu: {
              protocol: "Kubelet readiness + liveness",
              before: { startupSucceeded: true },
              after: { readiness: "200 OK (/readyz)", liveness: "200 OK (/healthz)" },
              changedKeys: ["readiness", "liveness"],
            },
            graphPatch: {
              nodeMetrics: {
                startup: { health: "healthy", badgeText: "PASSED" },
                ready: { health: "healthy", badgeText: "200 READY" },
                live: { health: "healthy", badgeText: "200 ALIVE" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m2-k8s-gpu/charts/ai-inference-service/templates/deployment.yaml",
              symbol: "readinessProbe",
            },
            narrationTh: "Step 2: โหลดเสร็จ → readinessProbe ผ่าน (เพิ่มเข้า EndpointSlice) และ livenessProbe เริ่มตรวจเฉพาะ Event Loop",
          },
          {
            step: 2,
            tMs: 90,
            plane: "control",
            packetId: "pkt-m2-p-03",
            label: "ลบ startupProbe → CrashLoopBackOff",
            fromNode: "live",
            toNode: "gpu",
            status: "error",
            pdu: {
              protocol: "Misconfigured Deployment (No startupProbe)",
              before: { startupProbe: "REMOVED", modelLoadSec: 45 },
              after: { livenessKilledAtSec: 30, containerState: "CrashLoopBackOff" },
              changedKeys: ["containerState"],
            },
            graphPatch: {
              nodeMetrics: {
                startup: { health: "critical", badgeText: "REMOVED" },
                live: { health: "critical", badgeText: "KILL @ 30s" },
                gpu: { health: "critical", badgeText: "CRASHLOOP" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/02-kubernetes-gpu-orchestration.md",
              symbol: "CrashLoopBackOff",
            },
            narrationTh: "เทียบกรณีลบ startupProbe: livenessProbe ยิงทันทีและฆ่า Pod ก่อนโหลด Weight เสร็จ → วนลูป CrashLoopBackOff ไม่รู้จบ!",
          },
        ],
      };
    }
  }
}
