/**
 * Pure deterministic simulation engine for Module 7:
 * AI Cluster Scheduling & Training Infrastructure — Kueue, DRA, and Slurm.
 *
 * Parity sources (read-only ../handbook/):
 *   - chapters/07-cluster-training-kueue-dra-slurm.md (§3.1–§3.4, §5–§6)
 *   - labs/m7-cluster-training/kueue/queues.yaml & sample-jobs.yaml
 *   - labs/m7-cluster-training/dra/gpu-dra-example.yaml
 *   - labs/m7-cluster-training/slurm-sim/slurm.conf & submit_mock_train.sbatch
 */

export const KUEUE_COHORT_SPEC = {
  cohort: "gpu-shared-cohort",
  totalClusterGpus: 6,
  training: {
    name: "training-team-cq",
    localQueue: "training-team-lq",
    nominalQuota: 4,
    borrowingLimit: 2,
    defaultLendingLimit: 4,
    priority: 1000,
    priorityClass: "training-high-priority",
    borrowWithinCohort: "LowerPriority",
  },
  research: {
    name: "research-team-cq",
    localQueue: "research-team-lq",
    nominalQuota: 2,
    borrowingLimit: 4,
    defaultLendingLimit: 2,
    priority: 100,
    priorityClass: "research-low-priority",
    borrowWithinCohort: "Never",
  },
  terminationGracePeriodSeconds: 60,
  checkpointPath:
    "/cache/huggingface/checkpoints/research-eval-sweep-low/research_preempt.txt",
} as const;

export interface KueueCohortInput {
  trainingDemandGpus: number;
  researchDemandGpus: number;
  trainingLendingLimit?: number;
  reclaimWithinCohort?: "Any" | "Never";
  runAsPid1Exec?: boolean;
  usePersistentPvc?: boolean;
}

export interface SigtermCheckpointOutcome {
  active: boolean;
  signalDelivered: string;
  checkpointStatus:
    | "RUNNING"
    | "ATOMIC_PVC_SAVED"
    | "LOST_SIGKILL"
    | "EVICTED_EMPTYDIR_LOST";
  exitCode: number | null;
  requeued: boolean;
  wastedComputePct: number;
  writeOp: string;
  checkpointPath: string;
}

export interface KueueCohortResult {
  totalClusterGpus: number;
  trainingAllocated: number;
  researchAllocated: number;
  researchNominalUsed: number;
  researchBorrowed: number;
  reclaimedGpus: number;
  totalAllocated: number;
  utilizationPct: number;
  preemptionTriggered: boolean;
  starvationWarning: boolean;
  sigtermOutcome: SigtermCheckpointOutcome;
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

/**
 * Simulates Kueue `gpu-shared-cohort` (6 GPUs) borrowing, priority reclaim,
 * and PID-1 SIGTERM atomic PVC checkpointing (`exit 143`).
 */
export function simulateKueueCohort(input: KueueCohortInput): KueueCohortResult {
  const trainingDemand = clampInt(input.trainingDemandGpus, 0, 6);
  const researchDemand = clampInt(input.researchDemandGpus, 0, 6);
  const trainingLendingLimit = clampInt(input.trainingLendingLimit ?? 4, 0, 4);
  const reclaimWithinCohort = input.reclaimWithinCohort ?? "Any";
  const runAsPid1Exec = input.runAsPid1Exec ?? true;
  const usePersistentPvc = input.usePersistentPvc ?? true;

  const {
    totalClusterGpus,
    training: { nominalQuota: trainingNominal, borrowingLimit: trainingBorrowLimit },
    research: {
      nominalQuota: researchNominal,
      borrowingLimit: researchBorrowLimit,
      defaultLendingLimit: researchLendingLimit,
    },
  } = KUEUE_COHORT_SPEC;

  let trainingAllocated = 0;
  let researchAllocated = 0;
  let reclaimedGpus = 0;
  let preemptionTriggered = false;
  let starvationWarning = false;

  if (trainingDemand === 0) {
    const trainingIdle = trainingNominal;
    const researchEffectiveMax =
      researchNominal +
      Math.min(researchBorrowLimit, Math.min(trainingLendingLimit, trainingIdle));
    researchAllocated = Math.min(researchDemand, researchEffectiveMax);
  } else {
    const priorResearchBorrowed = Math.max(
      0,
      Math.min(
        researchDemand,
        researchNominal + Math.min(researchBorrowLimit, trainingLendingLimit),
      ) - researchNominal,
    );

    if (reclaimWithinCohort === "Any") {
      const trainingNominalNeed = Math.min(trainingDemand, trainingNominal);
      const researchIdleIfTrainingUsesNominal = Math.max(
        0,
        researchNominal - researchDemand,
      );
      const trainingCanBorrow = Math.min(
        trainingBorrowLimit,
        Math.min(researchLendingLimit, researchIdleIfTrainingUsesNominal),
      );
      trainingAllocated = Math.min(
        trainingDemand,
        totalClusterGpus,
        trainingNominalNeed + trainingCanBorrow,
      );

      const trainingIdle = Math.max(0, trainingNominal - trainingAllocated);
      const researchEffectiveMax =
        researchNominal +
        Math.min(researchBorrowLimit, Math.min(trainingLendingLimit, trainingIdle));
      researchAllocated = Math.min(
        researchDemand,
        Math.min(researchEffectiveMax, totalClusterGpus - trainingAllocated),
      );

      const researchBorrowedAfter = Math.max(0, researchAllocated - researchNominal);
      reclaimedGpus = Math.max(0, priorResearchBorrowed - researchBorrowedAfter);
      preemptionTriggered = reclaimedGpus > 0;
    } else {
      researchAllocated = Math.min(
        researchDemand,
        researchNominal + Math.min(researchBorrowLimit, trainingLendingLimit),
      );
      trainingAllocated = Math.min(
        trainingDemand,
        totalClusterGpus - researchAllocated,
      );
      starvationWarning =
        trainingAllocated < Math.min(trainingDemand, trainingNominal);
    }
  }

  const researchNominalUsed = Math.min(researchAllocated, researchNominal);
  const researchBorrowed = Math.max(0, researchAllocated - researchNominal);
  const totalAllocated = trainingAllocated + researchAllocated;
  const utilizationPct = roundTo((totalAllocated / totalClusterGpus) * 100, 1);

  let sigtermOutcome: SigtermCheckpointOutcome;
  if (!preemptionTriggered) {
    sigtermOutcome = {
      active: false,
      signalDelivered: "NONE",
      checkpointStatus: "RUNNING",
      exitCode: null,
      requeued: false,
      wastedComputePct: 0,
      writeOp: "N/A",
      checkpointPath: KUEUE_COHORT_SPEC.checkpointPath,
    };
  } else if (!runAsPid1Exec) {
    sigtermOutcome = {
      active: true,
      signalDelivered: "/bin/sh swallowed SIGTERM -> SIGKILL @ 60s",
      checkpointStatus: "LOST_SIGKILL",
      exitCode: 137,
      requeued: true,
      wastedComputePct: 100,
      writeOp: "NONE (killed before handler)",
      checkpointPath: "NONE",
    };
  } else if (!usePersistentPvc) {
    sigtermOutcome = {
      active: true,
      signalDelivered: "SIGTERM -> PID 1 (exec python3)",
      checkpointStatus: "EVICTED_EMPTYDIR_LOST",
      exitCode: 143,
      requeued: true,
      wastedComputePct: 100,
      writeOp: "os.replace() to ephemeral emptyDir (wiped on eviction)",
      checkpointPath: "/tmp/research_preempt.txt (LOST)",
    };
  } else {
    sigtermOutcome = {
      active: true,
      signalDelivered: "SIGTERM -> PID 1 (exec python3)",
      checkpointStatus: "ATOMIC_PVC_SAVED",
      exitCode: 143,
      requeued: true,
      wastedComputePct: 4,
      writeOp: "tmp + os.fsync() + os.replace()",
      checkpointPath: KUEUE_COHORT_SPEC.checkpointPath,
    };
  }

  return {
    totalClusterGpus,
    trainingAllocated,
    researchAllocated,
    researchNominalUsed,
    researchBorrowed,
    reclaimedGpus,
    totalAllocated,
    utilizationPct,
    preemptionTriggered,
    starvationWarning,
    sigtermOutcome,
  };
}

export interface TrainingMathInput {
  ckptTimeMin: number;
  mtbfHours: number;
  ckptIntervalMin: number;
  modelParamsB?: number;
  precisionBytes?: number;
  numGpus?: number;
  linkGbps?: number;
}

export interface TrainingMathResult {
  mtbfMin: number;
  tOptMin: number;
  goodputAtIntervalPct: number;
  goodputOptimalPct: number;
  gradBytesGb: number;
  vCommGbPerStep: number;
  commStepSec: number;
}

/**
 * Computes Young-Daly Optimal Checkpoint Interval (T_opt), Effective Training
 * Goodput (eta), and Ring-AllReduce communication volume per step (Ch7 §3.1 & §3.3).
 */
export function computeTrainingMath(input: TrainingMathInput): TrainingMathResult {
  const ckptTimeMin = Math.max(0.5, input.ckptTimeMin);
  const mtbfHours = Math.max(1, input.mtbfHours);
  const ckptIntervalMin = Math.max(1, input.ckptIntervalMin);
  const modelParamsB = Math.max(0.5, input.modelParamsB ?? 7);
  const precisionBytes = Math.max(1, input.precisionBytes ?? 2);
  const numGpus = Math.max(2, Math.round(input.numGpus ?? 4));
  const linkGbps = Math.max(1, input.linkGbps ?? 10);

  const mtbfMin = mtbfHours * 60;
  const tOptMin = roundTo(Math.sqrt(2 * ckptTimeMin * mtbfMin), 2);

  const calcGoodput = (intervalMin: number) =>
    roundTo(
      (intervalMin /
        (intervalMin + ckptTimeMin + intervalMin ** 2 / (2 * mtbfMin))) *
        100,
      2,
    );

  const goodputAtIntervalPct = calcGoodput(ckptIntervalMin);
  const goodputOptimalPct = calcGoodput(tOptMin);

  const gradBytesGb = roundTo(modelParamsB * precisionBytes, 2);
  const vCommGbPerStep = roundTo(
    2 * ((numGpus - 1) / numGpus) * gradBytesGb,
    2,
  );
  const linkGBytesPerSec = linkGbps / 8;
  const commStepSec = roundTo(vCommGbPerStep / linkGBytesPerSec, 2);

  return {
    mtbfMin,
    tOptMin,
    goodputAtIntervalPct,
    goodputOptimalPct,
    gradBytesGb,
    vCommGbPerStep,
    commStepSec,
  };
}

export interface DraCandidateGpu {
  id: string;
  name: string;
  driver: "gpu.nvidia.com" | "gpu.amd.com";
  arch: string;
  memoryGi: number;
  migCapable: boolean;
  node: string;
}

export const DRA_GPU_CATALOG: readonly DraCandidateGpu[] = [
  {
    id: "rtx-4050-6g",
    name: "NVIDIA RTX 4050 Laptop",
    driver: "gpu.nvidia.com",
    arch: "Ada Lovelace",
    memoryGi: 6,
    migCapable: false,
    node: "local-wsl2",
  },
  {
    id: "t4-16g",
    name: "NVIDIA T4",
    driver: "gpu.nvidia.com",
    arch: "Turing",
    memoryGi: 16,
    migCapable: false,
    node: "node-t4-01",
  },
  {
    id: "l4-24g",
    name: "NVIDIA L4",
    driver: "gpu.nvidia.com",
    arch: "Ada Lovelace",
    memoryGi: 24,
    migCapable: false,
    node: "node-l4-01",
  },
  {
    id: "a100-80g",
    name: "NVIDIA A100 SXM",
    driver: "gpu.nvidia.com",
    arch: "Ampere",
    memoryGi: 80,
    migCapable: true,
    node: "node-a100-01",
  },
  {
    id: "h100-80g",
    name: "NVIDIA H100 SXM",
    driver: "gpu.nvidia.com",
    arch: "Hopper",
    memoryGi: 80,
    migCapable: true,
    node: "node-h100-01",
  },
  {
    id: "mi300x-192g",
    name: "AMD Instinct MI300X",
    driver: "gpu.amd.com",
    arch: "CDNA3",
    memoryGi: 192,
    migCapable: false,
    node: "node-amd-01",
  },
];

export interface DraSelectorInput {
  minMemoryGi: number;
  driverFilter: "gpu.nvidia.com" | "any";
  requireMig: boolean;
  apiVersion: "resource.k8s.io/v1" | "resource.k8s.io/v1beta1";
}

export interface DraCandidateResult {
  device: DraCandidateGpu;
  compareToResult: -1 | 0 | 1;
  driverMatch: boolean;
  capacityMatch: boolean;
  migMatch: boolean;
  matched: boolean;
  reason: string;
}

export interface DraSelectorResult {
  apiVersion: "resource.k8s.io/v1" | "resource.k8s.io/v1beta1";
  k8sCompatNote: string;
  deviceClassCel: string;
  claimCel: string;
  results: DraCandidateResult[];
  matchedCount: number;
  boundDevice: DraCandidateGpu | null;
  claimStatus: "Bound" | "Pending (Unschedulable)";
}

/**
 * Evaluates Kubernetes DRA DeviceClass + ResourceClaimTemplate CEL expressions
 * (`device.capacity["gpu.nvidia.com"].memory.compareTo(quantity("<X>Gi")) >= 0`).
 */
export function evaluateDraSelector(input: DraSelectorInput): DraSelectorResult {
  const minMemoryGi = Math.max(1, Math.round(input.minMemoryGi));
  const deviceClassCel =
    input.driverFilter === "gpu.nvidia.com"
      ? 'device.driver == "gpu.nvidia.com"'
      : 'device.driver != ""';
  const claimCel =
    input.driverFilter === "any"
      ? `device.capacity[device.driver].memory.compareTo(quantity("${minMemoryGi}Gi")) >= 0`
      : `device.capacity["${input.driverFilter}"].memory.compareTo(quantity("${minMemoryGi}Gi")) >= 0`;

  const results: DraCandidateResult[] = DRA_GPU_CATALOG.map((device) => {
    const compareToResult: -1 | 0 | 1 =
      device.memoryGi > minMemoryGi
        ? 1
        : device.memoryGi === minMemoryGi
          ? 0
          : -1;
    const driverMatch =
      input.driverFilter === "any" || device.driver === input.driverFilter;
    const capacityMatch = compareToResult >= 0;
    const migMatch = !input.requireMig || device.migCapable;
    const matched = driverMatch && capacityMatch && migMatch;

    let reason = "Eligible for CDI bind";
    if (!driverMatch) {
      reason = `Rejected by DeviceClass (${device.driver} != ${input.driverFilter})`;
    } else if (!capacityMatch) {
      reason = `compareTo(${minMemoryGi}Gi) == -1 (${device.memoryGi}Gi < ${minMemoryGi}Gi)`;
    } else if (!migMatch) {
      reason = "Rejected: Hardware MIG capability required";
    }

    return {
      device,
      compareToResult,
      driverMatch,
      capacityMatch,
      migMatch,
      matched,
      reason,
    };
  });

  const boundDevice = results.find((r) => r.matched)?.device ?? null;
  const matchedCount = results.filter((r) => r.matched).length;

  return {
    apiVersion: input.apiVersion,
    k8sCompatNote:
      input.apiVersion === "resource.k8s.io/v1"
        ? "Kubernetes 1.34+ GA"
        : "Kubernetes 1.31–1.33 Beta Compatibility",
    deviceClassCel,
    claimCel,
    results,
    matchedCount,
    boundDevice,
    claimStatus: boundDevice ? "Bound" : "Pending (Unschedulable)",
  };
}

export type SlurmPhase =
  | "running"
  | "sigterm_preempt"
  | "c1_drain_xid79"
  | "requeued_resumed"
  | "completed";

export interface SlurmSimInput {
  phase: SlurmPhase;
  requeueEnabled: boolean;
  preemptAtStep: number;
}

export interface SlurmNodeStatus {
  name: "c1" | "c2";
  rank: 0 | 1;
  state: "ALLOC" | "IDLE" | "DRAIN";
  reason: string;
  step: number;
  loss: number;
}

export interface SlurmSimResult {
  clusterName: "m7-sim-cluster";
  partition: "normal";
  phase: SlurmPhase;
  shortBadge: string;
  jobState: string;
  exitCode: number | null;
  resumedFromStep: number;
  checkpointDir: string;
  checkpointFile: string;
  checkpointSaved: boolean;
  scontrolCmd: string | null;
  nodes: SlurmNodeStatus[];
  sinfoLines: string[];
  squeueLines: string[];
}

function stepLoss(step: number): number {
  return roundTo(2.5 - step * 0.25, 3);
}

/**
 * Simulates Slurm-in-Docker multi-node training (`srun --ntasks=2 --ntasks-per-node=1`),
 * `--signal=B:TERM@30` + `--requeue` (`exit 143`), and `c1` `GPU Xid 79` Drain/Resume.
 */
export function simulateSlurmCluster(input: SlurmSimInput): SlurmSimResult {
  const preemptAtStep = clampInt(input.preemptAtStep, 1, 4);
  const checkpointDir = "/data";
  const checkpointFile = "/data/checkpoint-101-rank{0,1}.state";

  if (input.phase === "running") {
    const loss = stepLoss(preemptAtStep);
    return {
      clusterName: "m7-sim-cluster",
      partition: "normal",
      phase: input.phase,
      shortBadge: `RUN ${preemptAtStep}/5`,
      jobState: "RUNNING",
      exitCode: null,
      resumedFromStep: 0,
      checkpointDir,
      checkpointFile,
      checkpointSaved: false,
      scontrolCmd: null,
      nodes: [
        { name: "c1", rank: 0, state: "ALLOC", reason: "none", step: preemptAtStep, loss },
        { name: "c2", rank: 1, state: "ALLOC", reason: "none", step: preemptAtStep, loss },
      ],
      sinfoLines: [
        "PARTITION AVAIL  TIMELIMIT  NODES  STATE NODELIST",
        "normal*      up   infinite      2  alloc c[1-2]",
      ],
      squeueLines: [
        "JOBID PARTITION     NAME     USER ST       TIME  NODES NODELIST(REASON)",
        "  101    normal m7-mock-    slurm  R       0:06      2 c[1-2]",
      ],
    };
  }

  if (input.phase === "sigterm_preempt") {
    const loss = stepLoss(preemptAtStep);
    if (input.requeueEnabled) {
      return {
        clusterName: "m7-sim-cluster",
        partition: "normal",
        phase: input.phase,
        shortBadge: "EXIT 143",
        jobState: "PREEMPTED_REQUEUE_143",
        exitCode: 143,
        resumedFromStep: 0,
        checkpointDir,
        checkpointFile,
        checkpointSaved: true,
        scontrolCmd: "scontrol requeue 101",
        nodes: [
          { name: "c1", rank: 0, state: "IDLE", reason: "SIGTERM atomic mv -f", step: preemptAtStep, loss },
          { name: "c2", rank: 1, state: "IDLE", reason: "SIGTERM atomic mv -f", step: preemptAtStep, loss },
        ],
        sinfoLines: [
          "PARTITION AVAIL  TIMELIMIT  NODES  STATE NODELIST",
          "normal*      up   infinite      2   idle c[1-2]",
        ],
        squeueLines: [
          "JOBID PARTITION     NAME     USER ST       TIME  NODES NODELIST(REASON)",
          "  101    normal m7-mock-    slurm PD       0:00      2 (JobHeldUser/Requeue)",
        ],
      };
    }
    return {
      clusterName: "m7-sim-cluster",
      partition: "normal",
      phase: input.phase,
      shortBadge: "FALSE DONE (0)",
      jobState: "FALSE_COMPLETED_DATA_LOSS",
      exitCode: 0,
      resumedFromStep: 0,
      checkpointDir,
      checkpointFile,
      checkpointSaved: false,
      scontrolCmd: null,
      nodes: [
        { name: "c1", rank: 0, state: "IDLE", reason: "exit 0 skipped --requeue", step: preemptAtStep, loss },
        { name: "c2", rank: 1, state: "IDLE", reason: "exit 0 skipped --requeue", step: preemptAtStep, loss },
      ],
      sinfoLines: [
        "PARTITION AVAIL  TIMELIMIT  NODES  STATE NODELIST",
        "normal*      up   infinite      2   idle c[1-2]",
      ],
      squeueLines: [
        "JOBID PARTITION     NAME     USER ST       TIME  NODES NODELIST(REASON)",
        "(empty — Job 101 wrongly marked COMPLETED with exit 0!)",
      ],
    };
  }

  if (input.phase === "c1_drain_xid79") {
    const loss = stepLoss(preemptAtStep);
    return {
      clusterName: "m7-sim-cluster",
      partition: "normal",
      phase: input.phase,
      shortBadge: "c1 DRAIN",
      jobState: "PENDING (ReqNodeNotAvail, c1 DRAIN)",
      exitCode: 143,
      resumedFromStep: 0,
      checkpointDir,
      checkpointFile,
      checkpointSaved: input.requeueEnabled,
      scontrolCmd: 'scontrol update NodeName=c1 State=DRAIN Reason="GPU Xid 79"',
      nodes: [
        { name: "c1", rank: 0, state: "DRAIN", reason: "GPU Xid 79", step: preemptAtStep, loss },
        { name: "c2", rank: 1, state: "IDLE", reason: "none", step: preemptAtStep, loss },
      ],
      sinfoLines: [
        "PARTITION AVAIL  TIMELIMIT  NODES  STATE NODELIST",
        "normal*      up   infinite      1  drain c1",
        "normal*      up   infinite      1   idle c2",
      ],
      squeueLines: [
        "JOBID PARTITION     NAME     USER ST       TIME  NODES NODELIST(REASON)",
        "  101    normal m7-mock-    slurm PD       0:00      2 (ReqNodeNotAvail)",
      ],
    };
  }

  if (input.phase === "requeued_resumed") {
    const resumedFrom = input.requeueEnabled ? preemptAtStep : 0;
    const nextStep = Math.min(5, resumedFrom + 1);
    const loss = stepLoss(nextStep);
    return {
      clusterName: "m7-sim-cluster",
      partition: "normal",
      phase: input.phase,
      shortBadge: input.requeueEnabled ? `RESUMED ${nextStep}/5` : "NO REQUEUE",
      jobState: input.requeueEnabled ? "REQUEUED_RESUMED" : "ABORTED_NO_REQUEUE",
      exitCode: input.requeueEnabled ? null : 0,
      resumedFromStep: resumedFrom,
      checkpointDir,
      checkpointFile,
      checkpointSaved: input.requeueEnabled,
      scontrolCmd: "scontrol update NodeName=c1 State=RESUME",
      nodes: [
        {
          name: "c1",
          rank: 0,
          state: input.requeueEnabled ? "ALLOC" : "IDLE",
          reason: input.requeueEnabled ? "none" : "not requeued",
          step: nextStep,
          loss,
        },
        {
          name: "c2",
          rank: 1,
          state: input.requeueEnabled ? "ALLOC" : "IDLE",
          reason: input.requeueEnabled ? "none" : "not requeued",
          step: nextStep,
          loss,
        },
      ],
      sinfoLines: [
        "PARTITION AVAIL  TIMELIMIT  NODES  STATE NODELIST",
        `normal*      up   infinite      2  ${input.requeueEnabled ? "alloc" : " idle"} c[1-2]`,
      ],
      squeueLines: [
        "JOBID PARTITION     NAME     USER ST       TIME  NODES NODELIST(REASON)",
        input.requeueEnabled
          ? "  101    normal m7-mock-    slurm  R       0:08      2 c[1-2]"
          : "(empty — Job 101 was not requeued)",
      ],
    };
  }

  // completed
  const finalLoss = stepLoss(5);
  return {
    clusterName: "m7-sim-cluster",
    partition: "normal",
    phase: input.phase,
    shortBadge: "DONE 5/5",
    jobState: "COMPLETED",
    exitCode: 0,
    resumedFromStep: input.requeueEnabled ? preemptAtStep : 0,
    checkpointDir,
    checkpointFile,
    checkpointSaved: true,
    scontrolCmd: null,
    nodes: [
      { name: "c1", rank: 0, state: "IDLE", reason: "none", step: 5, loss: finalLoss },
      { name: "c2", rank: 1, state: "IDLE", reason: "none", step: 5, loss: finalLoss },
    ],
    sinfoLines: [
      "PARTITION AVAIL  TIMELIMIT  NODES  STATE NODELIST",
      "normal*      up   infinite      2   idle c[1-2]",
    ],
    squeueLines: [
      "JOBID PARTITION     NAME     USER ST       TIME  NODES NODELIST(REASON)",
      "(empty — Job 101 COMPLETED cleanly)",
    ],
  };
}
