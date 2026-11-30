import { useEffect, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetricCell, MetricStrip } from "@/components/ui/metric-strip";
import { NumericStepper } from "@/components/ui/numeric-stepper";
import { StatusBanner } from "@/components/ui/status-banner";
import { Switch } from "@/components/ui/switch";
import { MACHINE_PROFILES, calculateRamBudget, type MachineProfileId } from "@/engine/m0RamBudget";
import { useHandbookStore } from "@/store/useHandbookStore";

export function M0RamBudgetSim() {
  const simPreset = useHandbookStore((s) => s.simPreset);
  const [profile, setProfile] = useState<MachineProfileId>("16gb");
  const [includeStack, setIncludeStack] = useState(true);
  const [vllm05b, setVllm05b] = useState(0);
  const [vllm15b, setVllm15b] = useState(0);
  const [mockPods, setMockPods] = useState(2);

  useEffect(() => {
    if (!simPreset || simPreset.chapterId !== "m0") return;
    if (simPreset.presetId === "oom-trap") {
      setProfile("16gb");
      setIncludeStack(true);
      setVllm05b(0);
      setVllm15b(2);
      setMockPods(0);
    } else if (simPreset.presetId === "mock-safe") {
      setProfile("16gb");
      setIncludeStack(true);
      setVllm05b(0);
      setVllm15b(0);
      setMockPods(2);
    }
  }, [simPreset]);

  const res = calculateRamBudget({
    profile,
    includeStack,
    vllmCpu05bPods: vllm05b,
    vllmCpu15bPods: vllm15b,
    mockVllmPods: mockPods,
  });

  const pct = (gb: number) => Math.min(100, (gb / res.limitRamGb) * 100);
  const statusTone =
    res.status === "oom" ? "rose" : res.status === "tight" ? "amber" : "emerald";

  return (
    <div className="space-y-4">
      {/* Header + Live Status */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--tone-cyan)]">
            Hybrid 85/15 &amp; 16GB RAM Budget Planner
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            ทดสอบความแตกต่างระหว่างการรัน vllm-cpu หลาย Pod กับ Mock vLLM (&lt;80MB/Pod)
          </p>
        </div>
        <Badge
          tone={statusTone}
          data-testid="m0-ram-status"
          className="font-mono font-bold tabular-nums"
        >
          {res.status === "oom"
            ? `OOM FREEZE (${res.totalRamGb} GB)`
            : res.status === "tight"
              ? `TIGHT (${res.totalRamGb} / ${res.limitRamGb} GB)`
              : `SAFE (${res.totalRamGb} / ${res.limitRamGb} GB)`}
        </Badge>
      </div>

      {/* Machine Profiles & Scenario Presets */}
      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(MACHINE_PROFILES) as MachineProfileId[]).map((id) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={profile === id ? "default" : "outline"}
              onClick={() => setProfile(id)}
              className="h-9 text-xs sm:h-8"
            >
              {MACHINE_PROFILES[id].label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="m0-preset-oom"
            onClick={() => {
              setProfile("16gb");
              setIncludeStack(true);
              setVllm05b(0);
              setVllm15b(2);
              setMockPods(0);
            }}
            className="h-9 text-xs font-semibold sm:h-8"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-[var(--tone-rose)]" aria-hidden="true" />
            Preset: 16GB OOM Trap (2× 1.5B)
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="m0-preset-safe"
            onClick={() => {
              setProfile("16gb");
              setIncludeStack(true);
              setVllm05b(0);
              setVllm15b(0);
              setMockPods(2);
            }}
            className="h-9 text-xs font-semibold sm:h-8"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--tone-emerald)]" aria-hidden="true" />
            Preset: 16GB Mock Safe (6.36 GB)
          </Button>
        </div>
      </div>

      {/* Controls Grid (2x2 on Desktop, 1-col on Mobile) */}
      <div className="grid grid-cols-1 gap-2.5 border-t border-border pt-3 text-xs sm:grid-cols-2">
        <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
          <label htmlFor="m0-stack-switch" className="cursor-pointer font-medium text-foreground">
            Prom + Redis + GW
          </label>
          <Switch id="m0-stack-switch" checked={includeStack} onCheckedChange={setIncludeStack} />
        </div>

        <div className="flex flex-col justify-between gap-1.5 rounded-[var(--radius-control)] border border-border bg-secondary/50 p-2.5">
          <label htmlFor="m0-vllm-05b" className="text-[11px] font-medium text-muted-foreground">
            vllm-cpu 0.5B Pods
          </label>
          <NumericStepper
            id="m0-vllm-05b"
            min={0}
            max={4}
            value={vllm05b}
            onChange={setVllm05b}
            ariaLabel="vllm-cpu 0.5B pods"
          />
        </div>

        <div className="flex flex-col justify-between gap-1.5 rounded-[var(--radius-control)] border border-border bg-secondary/50 p-2.5">
          <label htmlFor="m0-vllm-15b" className="text-[11px] font-medium text-muted-foreground">
            vllm-cpu 1.5B Pods
          </label>
          <NumericStepper
            id="m0-vllm-15b"
            min={0}
            max={4}
            value={vllm15b}
            onChange={setVllm15b}
            ariaLabel="vllm-cpu 1.5B pods"
          />
        </div>

        <div className="flex flex-col justify-between gap-1.5 rounded-[var(--radius-control)] border border-border bg-secondary/50 p-2.5">
          <label htmlFor="m0-mock-pods" className="text-[11px] font-medium text-muted-foreground">
            Mock vLLM Pods
          </label>
          <NumericStepper
            id="m0-mock-pods"
            min={0}
            max={8}
            value={mockPods}
            onChange={setMockPods}
            ariaLabel="Mock vLLM pods"
          />
        </div>
      </div>

      {/* Stacked RAM Bar + MetricStrip + StatusBanner */}
      <div className="space-y-3 border-t border-border pt-3">
        <div
          role="img"
          aria-label={`RAM usage ${res.totalRamGb} GB out of ${res.limitRamGb} GB`}
          className="flex h-3.5 w-full overflow-hidden rounded-full border border-border bg-secondary"
        >
          <div
            style={{ width: `${pct(res.osKindGb + res.stackGb)}%` }}
            className="bg-[var(--tone-cyan)]"
            title="OS/Kind + Stack"
          />
          <div
            style={{ width: `${pct(res.vllm05bGb + res.vllm15bGb)}%` }}
            className="bg-[var(--tone-rose)]"
            title="vllm-cpu Pods"
          />
          <div
            style={{ width: `${pct(res.mockGb)}%` }}
            className="bg-[var(--tone-emerald)]"
            title="Mock vLLM Pods"
          />
        </div>

        <MetricStrip className="grid-cols-1 sm:grid-cols-3">
          <MetricCell
            label="OS + Stack"
            value={`${(res.osKindGb + res.stackGb).toFixed(2)} GB`}
            tone="cyan"
          />
          <MetricCell
            label="vllm-cpu"
            value={`${(res.vllm05bGb + res.vllm15bGb).toFixed(2)} GB`}
            tone="rose"
          />
          <MetricCell
            label="Mock vLLM"
            value={`${res.mockGb.toFixed(2)} GB`}
            tone="emerald"
          />
        </MetricStrip>

        <StatusBanner
          tone={statusTone}
          icon={
            statusTone === "emerald" ? (
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            )
          }
        >
          {res.warning}
        </StatusBanner>
      </div>
    </div>
  );
}
