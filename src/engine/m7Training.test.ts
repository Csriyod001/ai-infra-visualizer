import { describe, expect, it } from "vitest";
import {
  computeTrainingMath,
  evaluateDraSelector,
  KUEUE_COHORT_SPEC,
  simulateKueueCohort,
  simulateSlurmCluster,
} from "./m7Training";

describe("M7 Cluster Training Engine (Kueue, DRA, Slurm, Young-Daly)", () => {
  it("models Kueue Cohort borrowing at 33% (no borrow), 67% (lendingLimit=2), and 100% (lendingLimit=4)", () => {
    const noBorrow = simulateKueueCohort({
      trainingDemandGpus: 0,
      researchDemandGpus: 6,
      trainingLendingLimit: 0,
    });
    expect(noBorrow.researchAllocated).toBe(2);
    expect(noBorrow.utilizationPct).toBe(33.3);

    const cap67 = simulateKueueCohort({
      trainingDemandGpus: 0,
      researchDemandGpus: 6,
      trainingLendingLimit: 2,
    });
    expect(cap67.researchAllocated).toBe(4);
    expect(cap67.researchBorrowed).toBe(2);
    expect(cap67.utilizationPct).toBe(66.7);

    const full100 = simulateKueueCohort({
      trainingDemandGpus: 0,
      researchDemandGpus: 6,
      trainingLendingLimit: 4,
    });
    expect(full100.researchAllocated).toBe(6);
    expect(full100.researchBorrowed).toBe(4);
    expect(full100.utilizationPct).toBe(100);
  });

  it("reclaims borrowed GPUs on Priority 1000 arrival and saves atomic PVC checkpoint with exit 143", () => {
    const preempt = simulateKueueCohort({
      trainingDemandGpus: 4,
      researchDemandGpus: 6,
      trainingLendingLimit: 4,
      reclaimWithinCohort: "Any",
      runAsPid1Exec: true,
      usePersistentPvc: true,
    });
    expect(preempt.trainingAllocated).toBe(4);
    expect(preempt.researchAllocated).toBe(2);
    expect(preempt.reclaimedGpus).toBe(4);
    expect(preempt.preemptionTriggered).toBe(true);
    expect(preempt.sigtermOutcome.checkpointStatus).toBe("ATOMIC_PVC_SAVED");
    expect(preempt.sigtermOutcome.exitCode).toBe(143);
    expect(preempt.sigtermOutcome.wastedComputePct).toBeLessThan(5);
    expect(preempt.sigtermOutcome.checkpointPath).toBe(KUEUE_COHORT_SPEC.checkpointPath);

    const sigkill = simulateKueueCohort({
      trainingDemandGpus: 4,
      researchDemandGpus: 6,
      runAsPid1Exec: false,
      usePersistentPvc: true,
    });
    expect(sigkill.sigtermOutcome.checkpointStatus).toBe("LOST_SIGKILL");
    expect(sigkill.sigtermOutcome.exitCode).toBe(137);
    expect(sigkill.sigtermOutcome.wastedComputePct).toBe(100);

    const emptyDir = simulateKueueCohort({
      trainingDemandGpus: 4,
      researchDemandGpus: 6,
      runAsPid1Exec: true,
      usePersistentPvc: false,
    });
    expect(emptyDir.sigtermOutcome.checkpointStatus).toBe("EVICTED_EMPTYDIR_LOST");
    expect(emptyDir.sigtermOutcome.wastedComputePct).toBe(100);

    const starved = simulateKueueCohort({
      trainingDemandGpus: 4,
      researchDemandGpus: 6,
      reclaimWithinCohort: "Never",
    });
    expect(starved.starvationWarning).toBe(true);
    expect(starved.trainingAllocated).toBe(0);
  });

  it("matches Ch7 §3.1 & §3.3 Young-Daly Goodput (120m -> 92.31%, 10m -> 66.51%) and Ring-AllReduce (21 GB/step)", () => {
    const opt = computeTrainingMath({
      ckptTimeMin: 5,
      mtbfHours: 24,
      ckptIntervalMin: 120,
    });
    expect(opt.tOptMin).toBe(120);
    expect(opt.goodputAtIntervalPct).toBe(92.31);
    expect(opt.goodputOptimalPct).toBe(92.31);
    expect(opt.gradBytesGb).toBe(14);
    expect(opt.vCommGbPerStep).toBe(21);
    expect(opt.commStepSec).toBe(16.8);

    const bad = computeTrainingMath({
      ckptTimeMin: 5,
      mtbfHours: 24,
      ckptIntervalMin: 10,
    });
    expect(bad.goodputAtIntervalPct).toBe(66.51);
  });

  it("evaluates DRA resource.k8s.io/v1 CEL compareTo(quantity('20Gi')) >= 0 and binds L4", () => {
    const dra = evaluateDraSelector({
      minMemoryGi: 20,
      driverFilter: "gpu.nvidia.com",
      requireMig: false,
      apiVersion: "resource.k8s.io/v1",
    });
    expect(dra.claimCel).toBe('device.capacity["gpu.nvidia.com"].memory.compareTo(quantity("20Gi")) >= 0');
    expect(dra.boundDevice?.id).toBe("l4-24g");
    expect(dra.claimStatus).toBe("Bound");
    expect(dra.matchedCount).toBe(3); // L4 24Gi, A100 80Gi, H100 80Gi

    const rtx = dra.results.find((r) => r.device.id === "rtx-4050-6g")!;
    expect(rtx.matched).toBe(false);
    expect(rtx.compareToResult).toBe(-1);

    const amd = dra.results.find((r) => r.device.id === "mi300x-192g")!;
    expect(amd.matched).toBe(false);
    expect(amd.driverMatch).toBe(false);
  });

  it("simulates Slurm c1 Xid 79 Drain, SIGTERM exit 143, and --requeue resume from checkpoint", () => {
    const preempt = simulateSlurmCluster({
      phase: "sigterm_preempt",
      requeueEnabled: true,
      preemptAtStep: 3,
    });
    expect(preempt.exitCode).toBe(143);
    expect(preempt.checkpointSaved).toBe(true);

    const drain = simulateSlurmCluster({
      phase: "c1_drain_xid79",
      requeueEnabled: true,
      preemptAtStep: 3,
    });
    expect(drain.nodes[0].state).toBe("DRAIN");
    expect(drain.nodes[0].reason).toBe("GPU Xid 79");

    const resumed = simulateSlurmCluster({
      phase: "requeued_resumed",
      requeueEnabled: true,
      preemptAtStep: 3,
    });
    expect(resumed.resumedFromStep).toBe(3);
    expect(resumed.nodes[0].step).toBe(4);
    expect(resumed.nodes[0].loss).toBe(1.5);

    const falseDone = simulateSlurmCluster({
      phase: "sigterm_preempt",
      requeueEnabled: false,
      preemptAtStep: 3,
    });
    expect(falseDone.exitCode).toBe(0);
    expect(falseDone.jobState).toBe("FALSE_COMPLETED_DATA_LOSS");
  });

  it("supports DRA driverFilter='any' without hardcoding gpu.nvidia.com, 6-GPU training borrow, and Slurm completed phase", () => {
    const anyDra = evaluateDraSelector({
      minMemoryGi: 20,
      driverFilter: "any",
      requireMig: false,
      apiVersion: "resource.k8s.io/v1",
    });
    expect(anyDra.claimCel).not.toContain('device.capacity["gpu.nvidia.com"]');
    expect(anyDra.claimCel).toContain('device.capacity[device.driver].memory.compareTo(quantity("20Gi")) >= 0');

    const trainBorrow6 = simulateKueueCohort({
      trainingDemandGpus: 6,
      researchDemandGpus: 0,
      trainingLendingLimit: 4,
    });
    expect(trainBorrow6.trainingAllocated).toBe(6);
    expect(trainBorrow6.utilizationPct).toBe(100);

    const slurmDone = simulateSlurmCluster({
      phase: "completed",
      requeueEnabled: true,
      preemptAtStep: 3,
    });
    expect(slurmDone.checkpointDir).toBe("/data");
    expect(slurmDone.jobState).toBe("COMPLETED");
  });
});
