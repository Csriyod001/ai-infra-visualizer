import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Cpu, HardDrive, Layers, Server, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetricCell, MetricStrip } from "@/components/ui/metric-strip";
import { NumericStepper } from "@/components/ui/numeric-stepper";
import { Slider } from "@/components/ui/slider";
import { StatusBanner } from "@/components/ui/status-banner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  computeTrainingMath,
  evaluateDraSelector,
  KUEUE_COHORT_SPEC,
  simulateKueueCohort,
  simulateSlurmCluster,
  type SlurmPhase,
} from "@/engine/m7Training";
import { useHandbookStore } from "@/store/useHandbookStore";

const DRA_MEMORY_PRESETS = [6, 16, 20, 40, 80] as const;

export function M7ClusterTrainingSim() {
  const simPreset = useHandbookStore((s) => s.simPreset);

  const [activeTab, setActiveTab] = useState<"kueue" | "dra" | "slurm">("kueue");

  // Kueue Cohort state
  const [trainingDemandGpus, setTrainingDemandGpus] = useState(0);
  const [researchDemandGpus, setResearchDemandGpus] = useState(6);
  const [trainingLendingLimit, setTrainingLendingLimit] = useState(4);
  const [reclaimAny, setReclaimAny] = useState(true);
  const [runAsPid1Exec, setRunAsPid1Exec] = useState(true);
  const [usePersistentPvc, setUsePersistentPvc] = useState(true);
  const [ckptIntervalMin, setCkptIntervalMin] = useState(120);

  // DRA v1 CEL state
  const [apiVersion, setApiVersion] = useState<"resource.k8s.io/v1" | "resource.k8s.io/v1beta1">(
    "resource.k8s.io/v1",
  );
  const [minMemoryGi, setMinMemoryGi] = useState(20);
  const [nvidiaOnly, setNvidiaOnly] = useState(true);
  const [requireMig, setRequireMig] = useState(false);

  // Slurm Requeue state
  const [slurmPhase, setSlurmPhase] = useState<SlurmPhase>("running");
  const [requeueEnabled, setRequeueEnabled] = useState(true);
  const [preemptAtStep, setPreemptAtStep] = useState(3);

  useEffect(() => {
    if (!simPreset || simPreset.chapterId !== "m7") return;
    if (simPreset.presetId === "kueue-preempt") {
      setActiveTab("kueue");
      setTrainingDemandGpus(4);
      setResearchDemandGpus(6);
      setTrainingLendingLimit(4);
      setReclaimAny(true);
      setRunAsPid1Exec(true);
      setUsePersistentPvc(true);
    } else if (simPreset.presetId === "dra-cel") {
      setActiveTab("dra");
      setApiVersion("resource.k8s.io/v1");
      setMinMemoryGi(20);
      setNvidiaOnly(true);
      setRequireMig(false);
    } else if (simPreset.presetId === "slurm-requeue") {
      setActiveTab("slurm");
      setSlurmPhase("requeued_resumed");
      setRequeueEnabled(true);
      setPreemptAtStep(3);
    }
  }, [simPreset]);

  const kueue = simulateKueueCohort({
    trainingDemandGpus,
    researchDemandGpus,
    trainingLendingLimit,
    reclaimWithinCohort: reclaimAny ? "Any" : "Never",
    runAsPid1Exec,
    usePersistentPvc,
  });

  const math = computeTrainingMath({
    ckptTimeMin: 5,
    mtbfHours: 24,
    ckptIntervalMin,
    modelParamsB: 7,
    precisionBytes: 2,
    numGpus: 4,
    linkGbps: 10,
  });

  const dra = evaluateDraSelector({
    minMemoryGi,
    driverFilter: nvidiaOnly ? "gpu.nvidia.com" : "any",
    requireMig,
    apiVersion,
  });

  const slurm = simulateSlurmCluster({
    phase: slurmPhase,
    requeueEnabled,
    preemptAtStep,
  });

  // Build 6-GPU visual slots for Kueue Cohort
  const gpuSlots = Array.from({ length: kueue.totalClusterGpus }, (_, idx) => {
    if (idx < kueue.trainingAllocated) {
      return { idx, owner: "train" as const, label: "Train P1000" };
    }
    if (idx < kueue.trainingAllocated + kueue.researchNominalUsed) {
      return { idx, owner: "res-nom" as const, label: "Res Nominal" };
    }
    if (idx < kueue.totalAllocated) {
      return { idx, owner: "res-borrow" as const, label: "Res Borrow" };
    }
    return { idx, owner: "idle" as const, label: "Idle" };
  });

  return (
    <div className="space-y-4 text-xs">
      {/* Persistent Top Summary Strip */}
      <MetricStrip data-testid="m7-summary-strip" className="grid-cols-2">
        <MetricCell
          label="Cohort Util"
          value={`${kueue.utilizationPct}% (${kueue.totalAllocated}/6)`}
          sublabel={kueue.preemptionTriggered ? "Reclaimed P1000" : "gpu-shared-cohort"}
          tone={kueue.starvationWarning ? "rose" : kueue.utilizationPct >= 66 ? "emerald" : "amber"}
        />
        <MetricCell
          label="Goodput η"
          value={`${math.goodputAtIntervalPct}%`}
          sublabel={`T_opt=${math.tOptMin}m (${math.goodputOptimalPct}%)`}
          tone={math.goodputAtIntervalPct >= 85 ? "emerald" : "amber"}
        />
        <MetricCell
          label="DRA Claim"
          value={dra.boundDevice ? dra.boundDevice.name.replace("NVIDIA ", "") : "Pending"}
          sublabel={`${dra.matchedCount}/${dra.results.length} eligible`}
          tone={dra.boundDevice ? "cyan" : "rose"}
        />
        <MetricCell
          label="Slurm State"
          value={slurm.shortBadge}
          sublabel={slurm.clusterName}
          tone={
            slurm.phase === "c1_drain_xid79" || slurm.jobState === "FALSE_COMPLETED_DATA_LOSS"
              ? "rose"
              : "emerald"
          }
        />
      </MetricStrip>

      {/* 3 Internal Sub-Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "kueue" | "dra" | "slurm")}
        className="space-y-3"
      >
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger
            value="kueue"
            data-testid="m7-tab-kueue"
            className="min-h-10 text-xs sm:min-h-8"
          >
            Kueue Cohort
          </TabsTrigger>
          <TabsTrigger
            value="dra"
            data-testid="m7-tab-dra"
            className="min-h-10 text-xs sm:min-h-8"
          >
            DRA v1 CEL
          </TabsTrigger>
          <TabsTrigger
            value="slurm"
            data-testid="m7-tab-slurm"
            className="min-h-10 text-xs sm:min-h-8"
          >
            Slurm Requeue
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Kueue Cohort Borrowing, Preemption & Young-Daly Goodput */}
        <TabsContent value="kueue" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-foreground">
              Cohort: <code className="font-mono text-[11px]">{KUEUE_COHORT_SPEC.cohort}</code> (6 GPUs)
            </span>
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="m7-preset-borrow-100"
                onClick={() => {
                  setTrainingDemandGpus(0);
                  setResearchDemandGpus(6);
                  setTrainingLendingLimit(4);
                  setReclaimAny(true);
                }}
                className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
              >
                Idle Borrow 6/6
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="m7-preset-preempt"
                onClick={() => {
                  setTrainingDemandGpus(4);
                  setResearchDemandGpus(6);
                  setTrainingLendingLimit(4);
                  setReclaimAny(true);
                  setRunAsPid1Exec(true);
                  setUsePersistentPvc(true);
                }}
                className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
              >
                Preempt (Prio 1000)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="m7-preset-cap-67"
                onClick={() => {
                  setTrainingDemandGpus(0);
                  setResearchDemandGpus(6);
                  setTrainingLendingLimit(2);
                }}
                className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
              >
                Cap lendingLimit=2
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-1.5">
              <label htmlFor="m7-train-demand" className="font-medium text-foreground">
                Train Demand
              </label>
              <NumericStepper
                id="m7-train-demand"
                ariaLabel="Training team GPU demand"
                value={trainingDemandGpus}
                min={0}
                max={6}
                onChange={setTrainingDemandGpus}
                className="w-28 shrink-0"
              />
            </div>
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-1.5">
              <label htmlFor="m7-res-demand" className="font-medium text-foreground">
                Research Demand
              </label>
              <NumericStepper
                id="m7-res-demand"
                ariaLabel="Research team GPU demand"
                value={researchDemandGpus}
                min={0}
                max={6}
                onChange={setResearchDemandGpus}
                className="w-28 shrink-0"
              />
            </div>
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-1.5 sm:col-span-2">
              <label htmlFor="m7-lending-limit" className="font-medium text-foreground">
                lendingLimit
              </label>
              <NumericStepper
                id="m7-lending-limit"
                ariaLabel="Training ClusterQueue lendingLimit"
                value={trainingLendingLimit}
                min={0}
                max={4}
                onChange={setTrainingLendingLimit}
                className="w-28 shrink-0"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-1.5">
              <label htmlFor="m7-reclaim-any" className="cursor-pointer font-medium text-foreground">
                reclaim: Any
              </label>
              <Switch
                id="m7-reclaim-any"
                data-testid="m7-reclaim-any"
                checked={reclaimAny}
                onCheckedChange={setReclaimAny}
              />
            </div>
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-1.5">
              <label htmlFor="m7-pid1-exec" className="cursor-pointer font-medium text-foreground">
                PID-1 exec python3
              </label>
              <Switch
                id="m7-pid1-exec"
                data-testid="m7-pid1-exec"
                checked={runAsPid1Exec}
                onCheckedChange={setRunAsPid1Exec}
              />
            </div>
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-1.5">
              <label htmlFor="m7-pvc-ckpt" className="cursor-pointer font-medium text-foreground">
                Persistent PVC
              </label>
              <Switch
                id="m7-pvc-ckpt"
                data-testid="m7-pvc-ckpt"
                checked={usePersistentPvc}
                onCheckedChange={setUsePersistentPvc}
              />
            </div>
          </div>

          {/* 6-GPU Allocation Bar */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {gpuSlots.map((slot) => {
              const toneClass =
                slot.owner === "train"
                  ? "border-[var(--tone-cyan-border)] bg-[var(--tone-cyan-bg)] text-[var(--tone-cyan)]"
                  : slot.owner === "res-nom"
                    ? "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)]"
                    : slot.owner === "res-borrow"
                      ? "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber)]"
                      : "border-border bg-secondary/30 text-muted-foreground";
              return (
                <div
                  key={slot.idx}
                  className={`rounded-[var(--radius-control)] border px-2 py-1.5 text-center font-mono text-[10px] font-semibold tabular-nums ${toneClass}`}
                >
                  <div>GPU #{slot.idx}</div>
                  <div className="text-[10px]">{slot.label}</div>
                </div>
              );
            })}
          </div>

          <StatusBanner
            tone={
              kueue.starvationWarning || kueue.sigtermOutcome.wastedComputePct === 100
                ? "rose"
                : kueue.preemptionTriggered
                  ? "amber"
                  : "emerald"
            }
            data-testid="m7-kueue-outcome"
            icon={
              kueue.starvationWarning || kueue.sigtermOutcome.wastedComputePct === 100 ? (
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
            className="font-mono text-[11px] leading-relaxed tabular-nums"
          >
            {kueue.starvationWarning
              ? `Starvation: reclaimWithinCohort=Never ทำให้ training-team (Prio 1000) ได้เพียง ${kueue.trainingAllocated}/${trainingDemandGpus} GPUs`
              : kueue.preemptionTriggered
                ? `Preempted ${kueue.reclaimedGpus} GPUs · ${kueue.sigtermOutcome.signalDelivered} · ${kueue.sigtermOutcome.writeOp} -> exit ${kueue.sigtermOutcome.exitCode} (Wasted ${kueue.sigtermOutcome.wastedComputePct}%)`
                : `Steady Cohort: Training ${kueue.trainingAllocated}/4 + Research ${kueue.researchAllocated} (Borrowed ${kueue.researchBorrowed}) = ${kueue.totalAllocated}/6 GPUs (${kueue.utilizationPct}%)`}
          </StatusBanner>

          {/* Young-Daly Optimal Checkpoint & Ring-AllReduce */}
          <div className="space-y-2.5 border-t border-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-foreground">
                Young-Daly Checkpoint Interval (T_ckpt=5m, MTBF=24h)
              </span>
              <span className="font-mono font-bold tabular-nums text-[var(--tone-cyan)]">
                T = {ckptIntervalMin} min (T_opt = {math.tOptMin} min)
              </span>
            </div>
            <Slider
              aria-label="Checkpoint interval minutes"
              min={10}
              max={240}
              step={10}
              value={[ckptIntervalMin]}
              onValueChange={([v]) => setCkptIntervalMin(v)}
            />
            <MetricStrip className="grid-cols-1 sm:grid-cols-3">
              <MetricCell
                label="Effective Goodput η"
                value={`${math.goodputAtIntervalPct}%`}
                sublabel={ckptIntervalMin === 10 ? "66.51% (เซฟถี่เกินไป)" : "Optimal 92.31% @ 120m"}
                tone={math.goodputAtIntervalPct >= 85 ? "emerald" : "amber"}
              />
              <MetricCell
                label="Ring-AllReduce (7B, N=4)"
                value={`${math.vCommGbPerStep} GB/step`}
                sublabel="2·(N-1)/N · 14 GB"
                tone="cyan"
              />
              <MetricCell
                label="10GbE Comm Time"
                value={`${math.commStepSec} s/step`}
                sublabel="1.25 GB/s link"
                tone="amber"
              />
            </MetricStrip>
          </div>
        </TabsContent>

        {/* Tab 2: Kubernetes DRA (resource.k8s.io/v1 GA) CEL Selector */}
        <TabsContent value="dra" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span className="font-semibold text-foreground">DRA CEL Device Selector</span>
            </div>
            <div className="flex gap-1.5">
              {(["resource.k8s.io/v1", "resource.k8s.io/v1beta1"] as const).map((ver) => (
                <Button
                  key={ver}
                  type="button"
                  size="sm"
                  variant={apiVersion === ver ? "default" : "outline"}
                  onClick={() => setApiVersion(ver)}
                  className="min-h-10 px-2.5 font-mono text-[11px] sm:min-h-7 sm:h-7"
                >
                  {ver === "resource.k8s.io/v1" ? "v1 (GA 1.34+)" : "v1beta1 (1.31–33)"}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">min VRAM:</span>
            {DRA_MEMORY_PRESETS.map((mem) => (
              <Button
                key={mem}
                type="button"
                size="sm"
                variant={minMemoryGi === mem ? "default" : "outline"}
                data-testid={`m7-dra-mem-${mem}`}
                onClick={() => setMinMemoryGi(mem)}
                className="min-h-10 px-2.5 font-mono text-xs tabular-nums sm:min-h-7 sm:h-7"
              >
                {mem}Gi
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-1.5">
              <label htmlFor="m7-dra-driver" className="cursor-pointer font-medium text-foreground">
                DeviceClass: gpu.nvidia.com
              </label>
              <Switch
                id="m7-dra-driver"
                checked={nvidiaOnly}
                onCheckedChange={setNvidiaOnly}
              />
            </div>
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-1.5">
              <label htmlFor="m7-dra-mig" className="cursor-pointer font-medium text-foreground">
                Require Hardware MIG
              </label>
              <Switch
                id="m7-dra-mig"
                checked={requireMig}
                onCheckedChange={setRequireMig}
              />
            </div>
          </div>

          <pre className="overflow-x-auto rounded-[var(--radius-control)] border border-border bg-[var(--code-bg)] px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground">
            <code>{`# ${dra.k8sCompatNote} (${dra.apiVersion})\nDeviceClass: ${dra.deviceClassCel}\nClaim CEL:   ${dra.claimCel}`}</code>
          </pre>

          <div data-testid="m7-dra-results" className="space-y-1.5">
            {dra.results.map((r) => {
              const isBound = dra.boundDevice?.id === r.device.id;
              return (
                <div
                  key={r.device.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <span>{r.device.name}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        ({r.device.memoryGi}Gi · {r.device.arch})
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-muted-foreground">
                      {r.reason} · compareTo={r.compareToResult}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isBound && (
                      <Badge tone="cyan" className="font-mono text-[10px] font-bold">
                        CDI BOUND
                      </Badge>
                    )}
                    <Badge
                      tone={r.matched ? "emerald" : "rose"}
                      className="font-mono text-[10px] font-bold"
                    >
                      {r.matched ? "MATCH" : "REJECTED"}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        </TabsContent>

        {/* Tab 3: Slurm Multi-Node Training & Xid 79 Drain / Requeue */}
        <TabsContent value="slurm" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Server className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span className="font-semibold text-foreground">
                Slurm-in-Docker (<code className="font-mono">srun --ntasks=2 --ntasks-per-node=1</code>)
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={slurmPhase === "running" ? "default" : "outline"}
                data-testid="m7-slurm-run"
                onClick={() => setSlurmPhase("running")}
                className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
              >
                sbatch Run
              </Button>
              <Button
                type="button"
                size="sm"
                variant={slurmPhase === "sigterm_preempt" ? "default" : "outline"}
                data-testid="m7-slurm-preempt"
                onClick={() => setSlurmPhase("sigterm_preempt")}
                className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
              >
                SIGTERM Preempt
              </Button>
              <Button
                type="button"
                size="sm"
                variant={slurmPhase === "c1_drain_xid79" ? "default" : "outline"}
                data-testid="m7-slurm-drain"
                onClick={() => setSlurmPhase("c1_drain_xid79")}
                className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
              >
                Drain c1 (Xid 79)
              </Button>
              <Button
                type="button"
                size="sm"
                variant={slurmPhase === "requeued_resumed" ? "default" : "outline"}
                data-testid="m7-slurm-resume"
                onClick={() => setSlurmPhase("requeued_resumed")}
                className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
              >
                Resume &amp; Requeue
              </Button>
              <Button
                type="button"
                size="sm"
                variant={slurmPhase === "completed" ? "default" : "outline"}
                data-testid="m7-slurm-completed"
                onClick={() => setSlurmPhase("completed")}
                className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
              >
                Completed (5/5)
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-1.5">
              <label htmlFor="m7-slurm-requeue" className="cursor-pointer font-medium text-foreground">
                #SBATCH --requeue + exit 143
              </label>
              <Switch
                id="m7-slurm-requeue"
                checked={requeueEnabled}
                onCheckedChange={setRequeueEnabled}
              />
            </div>
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-1.5">
              <label htmlFor="m7-slurm-step" className="font-medium text-foreground">
                Preempt @ Step
              </label>
              <NumericStepper
                id="m7-slurm-step"
                ariaLabel="Slurm preemption step"
                value={preemptAtStep}
                min={1}
                max={4}
                onChange={setPreemptAtStep}
                className="w-28 shrink-0"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {slurm.nodes.map((node) => (
              <div
                key={node.name}
                className="space-y-1 rounded-[var(--radius-control)] border border-border bg-secondary/30 p-3 font-mono text-[11px] tabular-nums"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-foreground">
                    Node {node.name} (rank={node.rank})
                  </span>
                  <Badge
                    tone={
                      node.state === "DRAIN"
                        ? "rose"
                        : node.state === "ALLOC"
                          ? "emerald"
                          : "amber"
                    }
                    className="text-[10px]"
                  >
                    {node.state}
                  </Badge>
                </div>
                <div className="text-muted-foreground">
                  step={node.step}/5 · loss={node.loss.toFixed(3)} · reason={node.reason}
                </div>
              </div>
            ))}
          </div>

          <StatusBanner
            tone={
              slurm.jobState === "FALSE_COMPLETED_DATA_LOSS" || slurm.phase === "c1_drain_xid79"
                ? "rose"
                : "emerald"
            }
            icon={
              slurm.jobState === "FALSE_COMPLETED_DATA_LOSS" || slurm.phase === "c1_drain_xid79" ? (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
            className="font-mono text-[11px] leading-relaxed"
          >
            {slurm.jobState === "FALSE_COMPLETED_DATA_LOSS"
              ? "Trap: exit 0 ทำให้ Slurm คิดว่างานเสร็จแล้ว (COMPLETED) และทิ้ง step ที่เหลือทั้งหมด — ต้องออกด้วย exit 143!"
              : `Job State: ${slurm.jobState} · Shared Checkpoint: ${slurm.checkpointDir} (${slurm.checkpointSaved ? "mv -f SAVED" : "not yet saved"})`}
          </StatusBanner>

          <pre
            data-testid="m7-slurm-status"
            className="overflow-x-auto rounded-[var(--radius-control)] border border-border bg-[var(--code-bg)] px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground"
          >
            <code>{`${slurm.scontrolCmd ? `$ docker exec m7-slurmctld ${slurm.scontrolCmd}\n` : ""}$ sinfo\n${slurm.sinfoLines.join("\n")}\n$ squeue\n${slurm.squeueLines.join("\n")}`}</code>
          </pre>
        </TabsContent>
      </Tabs>

      {/* SPEC Guardrail #10 Transparency Footer */}
      <StatusBanner
        tone="amber"
        icon={<Layers className="h-3.5 w-3.5" aria-hidden="true" />}
        className="text-[11px]"
      >
        <b>Rule 10 Transparency:</b> ตัวเลข Cohort (6 GPUs), Goodput (92.31%) และ Slurm-in-Docker เป็นค่าจำลองเชิงโครงสร้าง — ไม่ใช่ SLA ของคลัสเตอร์ Production GPU จริง
      </StatusBanner>
    </div>
  );
}
