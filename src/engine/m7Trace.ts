import {
  evaluateDraSelector,
  KUEUE_COHORT_SPEC,
  simulateKueueCohort,
  simulateSlurmCluster,
} from "./m7Training";
import type { SimulationSession, TraceScenarioMeta } from "./traceSchema";

export const M7_SCENARIOS: TraceScenarioMeta[] = [
  {
    id: "m7-kueue-borrow-preempt",
    chapterId: "m7",
    label: "1. Kueue Cohort Borrow (6/6) & Preempt (143)",
    description:
      "research-team ยืมโควตาว่าง 6/6 (100%) แล้วถูก training-team (Prio 1000) ทวงคืน: PID-1 SIGTERM → os.replace() → exit 143",
  },
  {
    id: "m7-dra-cel-select",
    chapterId: "m7",
    label: "2. Kubernetes DRA v1 CEL Selector (20Gi)",
    description:
      "DeviceClass (gpu.nvidia.com) + CEL compareTo(quantity('20Gi')) >= 0 คัด RTX 4050 6Gi ออกและ Bind การ์ด L4 24Gi ผ่าน CDI",
  },
  {
    id: "m7-slurm-drain-requeue",
    chapterId: "m7",
    label: "3. Slurm c1 Xid 79 Drain & --requeue",
    description:
      "srun --ntasks=2 --ntasks-per-node=1 บน c1/c2 → Xid 79 Drain → SIGTERM exit 143 → Resume โหลด checkpoint เดิม",
  },
];

export function buildM7TraceSession(scenarioId: string): SimulationSession {
  if (scenarioId === "m7-dra-cel-select") {
    const dra = evaluateDraSelector({
      minMemoryGi: 20,
      driverFilter: "gpu.nvidia.com",
      requireMig: false,
      apiVersion: "resource.k8s.io/v1",
    });

    return {
      sessionId: "m7-dra-cel-select",
      chapterId: "m7",
      scenarioId,
      scenarioTitle: "Kubernetes DRA (resource.k8s.io/v1 GA) — CEL Device Selection",
      scenarioSubtitle: dra.claimCel,
      events: [
        {
          step: 0,
          tMs: 0,
          plane: "control",
          packetId: "pkt-dra-dc",
          label: "DeviceClass Filter",
          fromNode: "kueue",
          toNode: "dra",
          status: "ok",
          pdu: {
            protocol: "DRA DeviceClass (resource.k8s.io/v1)",
            before: { candidates: dra.results.length, apiVersion: dra.apiVersion },
            after: {
              deviceClassCel: dra.deviceClassCel,
              nvidiaCount: dra.results.filter((r) => r.driverMatch).length,
              rejectedNonNvidia: dra.results.filter((r) => !r.driverMatch).map((r) => r.device.name),
            },
            changedKeys: ["nvidiaCount", "rejectedNonNvidia"],
          },
          graphPatch: {
            nodeMetrics: {
              dra: { health: "healthy", badgeText: "DRIVER OK" },
            },
          },
          codeRef: {
            file: "../handbook/labs/m7-cluster-training/dra/gpu-dra-example.yaml",
            symbol: "DeviceClass",
          },
          narrationTh:
            "DeviceClass กรองเฉพาะ device.driver == \"gpu.nvidia.com\" ตัดอุปกรณ์ driver อื่นออกก่อนประเมิน ResourceClaimTemplate",
        },
        {
          step: 1,
          tMs: 40,
          plane: "control",
          packetId: "pkt-dra-cel",
          label: `CEL >= 20Gi (${dra.matchedCount} Match)`,
          fromNode: "dra",
          toNode: "nodes",
          status: "ok",
          pdu: {
            protocol: "DRA ResourceClaimTemplate CEL",
            before: { claimCel: dra.claimCel },
            after: {
              matchedCount: dra.matchedCount,
              rejectedSmallVram: dra.results
                .filter((r) => r.driverMatch && !r.capacityMatch)
                .map((r) => `${r.device.name} (${r.device.memoryGi}Gi)`),
              boundDevice: dra.boundDevice?.name,
              claimStatus: dra.claimStatus,
            },
            changedKeys: ["matchedCount", "boundDevice", "claimStatus"],
          },
          graphPatch: {
            nodeMetrics: {
              dra: { health: "healthy", badgeText: `${dra.matchedCount}/6 MATCH` },
              nodes: { health: "healthy", badgeText: `CDI: ${dra.boundDevice?.name}` },
            },
          },
          codeRef: {
            file: "../handbook/labs/m7-cluster-training/dra/gpu-dra-example.yaml",
            symbol: "l4-gpu-claim-template",
          },
          narrationTh: `CEL compareTo(quantity("20Gi")) >= 0 คัด RTX 4050 (6Gi) และ T4 (16Gi) ออก แล้ว Bind ${dra.boundDevice?.name} (24Gi) ผ่าน CDI อย่างปลอดภัย`,
        },
        {
          step: 2,
          tMs: 85,
          plane: "data",
          packetId: "pkt-dra-pod",
          label: "Pod Running (UID 10001)",
          fromNode: "dra",
          toNode: "nodes",
          status: "ok",
          pdu: {
            protocol: "Kubelet + CDI Runtime",
            before: { pod: "dra-training-worker", runAsUser: 10001 },
            after: {
              boundGpu: dra.boundDevice?.name,
              hfHome: "/cache/huggingface",
              vllmCacheRoot: "/tmp/vllm-cache",
            },
            changedKeys: ["boundGpu"],
          },
          graphPatch: {
            nodeMetrics: {
              nodes: { health: "healthy", badgeText: "L4 BOUND" },
            },
          },
          codeRef: {
            file: "../handbook/labs/m7-cluster-training/dra/gpu-dra-example.yaml",
            symbol: "dra-training-worker",
          },
          narrationTh:
            "dra-training-worker (UID 10001, readOnlyRootFilesystem) เริ่มทำงานบน NVIDIA L4 พร้อม HF_HOME=/cache/huggingface",
        },
      ],
    };
  }

  if (scenarioId === "m7-slurm-drain-requeue") {
    const run = simulateSlurmCluster({ phase: "running", requeueEnabled: true, preemptAtStep: 3 });
    const drain = simulateSlurmCluster({ phase: "c1_drain_xid79", requeueEnabled: true, preemptAtStep: 3 });
    const preempt = simulateSlurmCluster({ phase: "sigterm_preempt", requeueEnabled: true, preemptAtStep: 3 });
    const resumed = simulateSlurmCluster({ phase: "requeued_resumed", requeueEnabled: true, preemptAtStep: 3 });

    return {
      sessionId: "m7-slurm-drain-requeue",
      chapterId: "m7",
      scenarioId,
      scenarioTitle: "Slurm Multi-Node Training — Xid 79 Drain & --requeue (exit 143)",
      scenarioSubtitle: "srun --ntasks=2 --ntasks-per-node=1 บน m7-sim-cluster (c1, c2)",
      modeNote:
        "SPEC Guardrail #10: ตัวเลขและจังหวะเวลาจากชุดจำลอง Slurm-in-Docker (16GB safe) ไม่ใช่ SLA ของคลัสเตอร์ Slurm 1,000+ GPUs จริง",
      events: [
        {
          step: 0,
          tMs: 0,
          plane: "data",
          packetId: "pkt-slurm-run",
          label: `srun Step ${run.nodes[0].step}/5`,
          fromNode: "dra",
          toNode: "nodes",
          status: "ok",
          pdu: {
            protocol: "Slurm sbatch + srun",
            before: { nodes: "c[1-2]", ntasks: 2, ntasksPerNode: 1 },
            after: {
              jobState: run.jobState,
              step: run.nodes[0].step,
              loss: run.nodes[0].loss,
            },
            changedKeys: ["jobState", "step"],
          },
          graphPatch: {
            nodeMetrics: {
              nodes: { health: "healthy", badgeText: "c1/c2 ALLOC" },
            },
          },
          codeRef: {
            file: "../handbook/labs/m7-cluster-training/slurm-sim/submit_mock_train.sbatch",
            symbol: "srun",
          },
          narrationTh: `Slurm กระจาย rank 0 (c1) และ rank 1 (c2) รันเทรนถึง step ${run.nodes[0].step}/5 (loss=${run.nodes[0].loss})`,
        },
        {
          step: 1,
          tMs: 1200,
          plane: "telemetry",
          packetId: "pkt-slurm-xid",
          label: "c1 DRAIN (Xid 79)",
          fromNode: "nodes",
          toNode: "kueue",
          status: "error",
          pdu: {
            protocol: "scontrol Node Drain",
            before: { c1State: "ALLOC" },
            after: {
              scontrolCmd: drain.scontrolCmd,
              c1State: drain.nodes[0].state,
              reason: drain.nodes[0].reason,
            },
            changedKeys: ["c1State", "reason"],
          },
          graphPatch: {
            nodeMetrics: {
              nodes: { health: "critical", badgeText: "c1 DRAIN Xid79" },
            },
          },
          codeRef: {
            file: "../handbook/labs/m7-cluster-training/slurm-sim/slurm.conf",
            symbol: "NodeName=c1",
          },
          narrationTh:
            'ตรวจพบ GPU Xid 79 บน c1 → สั่ง scontrol update NodeName=c1 State=DRAIN Reason="GPU Xid 79" เพื่อกันไม่ให้งานใหม่ลงโหนดเสีย',
        },
        {
          step: 2,
          tMs: 2200,
          plane: "control",
          packetId: "pkt-slurm-term",
          label: "SIGTERM → exit 143",
          fromNode: "kueue",
          toNode: "nodes",
          status: "failover",
          pdu: {
            protocol: "Slurm --signal=B:TERM@30",
            before: { requeueEnabled: true },
            after: {
              exitCode: preempt.exitCode,
              checkpointSaved: preempt.checkpointSaved,
              checkpointFile: preempt.checkpointFile,
              jobState: preempt.jobState,
            },
            changedKeys: ["exitCode", "checkpointSaved", "jobState"],
          },
          graphPatch: {
            nodeMetrics: {
              nodes: { health: "degraded", badgeText: "CKPT EXIT 143" },
            },
          },
          codeRef: {
            file: "../handbook/labs/m7-cluster-training/slurm-sim/submit_mock_train.sbatch",
            symbol: "save_checkpoint_and_exit",
          },
          narrationTh:
            "trap SIGTERM เขียน checkpoint ด้วย mv -f ลง shared volume แล้วออกด้วย exit 143 (128+SIGTERM) เพื่อให้ Slurm honor --requeue",
        },
        {
          step: 3,
          tMs: 3600,
          plane: "control",
          packetId: "pkt-slurm-requeue",
          label: `Requeued Step ${resumed.nodes[0].step}/5`,
          fromNode: "kueue",
          toNode: "nodes",
          status: "scaling",
          pdu: {
            protocol: "Slurm --requeue Resume",
            before: { scontrolCmd: resumed.scontrolCmd },
            after: {
              jobState: resumed.jobState,
              resumedFromStep: resumed.resumedFromStep,
              currentStep: resumed.nodes[0].step,
              checkpointDir: resumed.checkpointDir,
            },
            changedKeys: ["jobState", "resumedFromStep", "currentStep"],
          },
          graphPatch: {
            nodeMetrics: {
              nodes: { health: "healthy", badgeText: `RESUMED ${resumed.nodes[0].step}/5` },
            },
          },
          codeRef: {
            file: "../handbook/labs/m7-cluster-training/slurm-sim/submit_mock_train.sbatch",
            symbol: "--requeue",
          },
          narrationTh: `หลังซ่อม c1 และสั่ง RESUME งานถูก Requeue อัตโนมัติและโหลด checkpoint ต่อที่ step ${resumed.nodes[0].step}/5 จาก ${resumed.checkpointDir}`,
        },
      ],
    };
  }

  // Default: m7-kueue-borrow-preempt
  const borrowed = simulateKueueCohort({
    trainingDemandGpus: 0,
    researchDemandGpus: 6,
    trainingLendingLimit: 4,
    reclaimWithinCohort: "Any",
    runAsPid1Exec: true,
    usePersistentPvc: true,
  });
  const preempted = simulateKueueCohort({
    trainingDemandGpus: 4,
    researchDemandGpus: 6,
    trainingLendingLimit: 4,
    reclaimWithinCohort: "Any",
    runAsPid1Exec: true,
    usePersistentPvc: true,
  });

  return {
    sessionId: "m7-kueue-borrow-preempt",
    chapterId: "m7",
    scenarioId: "m7-kueue-borrow-preempt",
    scenarioTitle: "Kueue Cohort Borrowing (6/6) & Priority Preemption (exit 143)",
    scenarioSubtitle: `${KUEUE_COHORT_SPEC.cohort}: training-team-cq (Prio 1000) vs research-team-cq (Prio 100)`,
    modeNote:
      "SPEC Guardrail #10: ตัวเลขจำลอง Cohort 6 GPUs และ Local Preemption Drill (ใช้เปรียบเทียบเชิงโครงสร้างก่อนรันบนคลัสเตอร์ GPU จริง)",
    events: [
      {
        step: 0,
        tMs: 0,
        plane: "control",
        packetId: "pkt-kueue-borrow",
        label: `Borrow ${borrowed.researchAllocated}/6 GPUs (${borrowed.utilizationPct}%)`,
        fromNode: "cq-res",
        toNode: "kueue",
        status: "ok",
        pdu: {
          protocol: "Kueue ClusterQueue Cohort",
          before: { researchNominal: 2, trainingIdle: 4, lendingLimit: 4 },
          after: {
            researchAllocated: borrowed.researchAllocated,
            researchBorrowed: borrowed.researchBorrowed,
            utilizationPct: borrowed.utilizationPct,
          },
          changedKeys: ["researchAllocated", "researchBorrowed", "utilizationPct"],
        },
        graphPatch: {
          nodeMetrics: {
            "cq-train": { health: "healthy", badgeText: "IDLE (LEND 4)" },
            "cq-res": { health: "healthy", badgeText: "BORROW 4/4" },
            kueue: { health: "healthy", badgeText: "UTIL 100%" },
          },
        },
        codeRef: {
          file: "../handbook/labs/m7-cluster-training/kueue/queues.yaml",
          symbol: "research-team-cq",
        },
        narrationTh: `training-team-cq ว่างงาน → research-team-cq ยืมเพิ่ม ${borrowed.researchBorrowed} GPUs (รวม ${borrowed.researchAllocated}/6 = ${borrowed.utilizationPct}% Utilization)`,
      },
      {
        step: 1,
        tMs: 500,
        plane: "control",
        packetId: "pkt-kueue-high",
        label: "Submit High-Prio (1000)",
        fromNode: "cq-train",
        toNode: "kueue",
        status: "scaling",
        pdu: {
          protocol: "Kueue WorkloadPriorityClass",
          before: { job: "training-llm-finetune-high", suspend: true },
          after: { priority: 1000, reclaimWithinCohort: "Any", reclaimedGpus: preempted.reclaimedGpus },
          changedKeys: ["reclaimedGpus"],
        },
        graphPatch: {
          nodeMetrics: {
            "cq-train": { health: "scaling", badgeText: "PRIO 1000" },
            kueue: { health: "degraded", badgeText: "RECLAIM 4" },
          },
        },
        codeRef: {
          file: "../handbook/labs/m7-cluster-training/kueue/sample-jobs.yaml",
          symbol: "training-llm-finetune-high",
        },
        narrationTh:
          "training-llm-finetune-high (Priority 1000) ถูกส่งเข้า training-team-lq → Kueue สั่ง reclaimWithinCohort: Any ทวงคืน 4 GPUs ทันที",
      },
      {
        step: 2,
        tMs: 1200,
        plane: "security",
        packetId: "pkt-kueue-sigterm",
        label: `SIGTERM → os.replace() → ${preempted.sigtermOutcome.exitCode}`,
        fromNode: "kueue",
        toNode: "cq-res",
        status: "failover",
        pdu: {
          protocol: "PID-1 SIGTERM + Atomic PVC",
          before: { gracePeriodSec: 60, pid1: "exec python3" },
          after: {
            checkpointStatus: preempted.sigtermOutcome.checkpointStatus,
            exitCode: preempted.sigtermOutcome.exitCode,
            wastedComputePct: preempted.sigtermOutcome.wastedComputePct,
            checkpointPath: preempted.sigtermOutcome.checkpointPath,
          },
          changedKeys: ["checkpointStatus", "exitCode", "wastedComputePct"],
        },
        graphPatch: {
          nodeMetrics: {
            "cq-res": { health: "degraded", badgeText: "EXIT 143 PVC" },
          },
        },
        codeRef: {
          file: "../handbook/labs/m7-cluster-training/kueue/sample-jobs.yaml",
          symbol: "handle_sigterm",
        },
        narrationTh:
          "research-eval-sweep-low (PID 1 exec python3) รับ SIGTERM เขียน atomic os.replace() ลง Persistent PVC แล้วออกด้วย exit 143 เพื่อ Requeue",
      },
      {
        step: 3,
        tMs: 2400,
        plane: "data",
        packetId: "pkt-kueue-admit",
        label: `Admitted ${preempted.trainingAllocated} GPUs`,
        fromNode: "dra",
        toNode: "nodes",
        status: "ok",
        pdu: {
          protocol: "Kueue Unsuspend + Gang Admit",
          before: { suspend: true },
          after: {
            trainingAllocated: preempted.trainingAllocated,
            researchAllocated: preempted.researchAllocated,
            utilizationPct: preempted.utilizationPct,
          },
          changedKeys: ["trainingAllocated", "researchAllocated"],
        },
        graphPatch: {
          nodeMetrics: {
            "cq-train": { health: "healthy", badgeText: "4/4 ACTIVE" },
            "cq-res": { health: "healthy", badgeText: "2/2 NOMINAL" },
            kueue: { health: "healthy", badgeText: "6/6 STEADY" },
            nodes: { health: "healthy", badgeText: "ADMITTED" },
          },
        },
        codeRef: {
          file: "../handbook/labs/m7-cluster-training/kueue/queues.yaml",
          symbol: "training-team-cq",
        },
        narrationTh: `Kueue unsuspend งาน Priority 1000 ได้ครบ ${preempted.trainingAllocated} GPUs ขณะที่ทีมวิจัยยังคงโควตา Nominal ${preempted.researchAllocated} GPUs (6/6 = 100%)`,
      },
    ],
  };
}
