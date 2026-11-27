import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
    res.status === "oom"
      ? "border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)]"
      : res.status === "tight"
        ? "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber)]"
        : "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)]";

  const clampInt = (raw: string, min: number, max: number) => {
    const v = Number(raw);
    if (!Number.isFinite(v)) return min;
    return Math.min(max, Math.max(min, Math.trunc(v)));
  };

  return (
    <div className="space-y-4">
      <Card className="gap-3 py-4">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-0">
          <div>
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-[var(--tone-cyan)]">
              Hybrid 85/15 &amp; 16GB RAM Budget Planner
            </CardTitle>
            <CardDescription className="text-[11px]">
              ทดสอบความแตกต่างระหว่างการรัน vllm-cpu หลาย Pod กับ Mock vLLM (&lt;80MB/Pod)
            </CardDescription>
          </div>
          <Badge variant="outline" data-testid="m0-ram-status" className={`font-bold tabular-nums ${statusTone}`}>
            {res.status === "oom"
              ? `OOM FREEZE (${res.totalRamGb} GB)`
              : res.status === "tight"
                ? `TIGHT (${res.totalRamGb} / ${res.limitRamGb} GB)`
                : `SAFE (${res.totalRamGb} / ${res.limitRamGb} GB)`}
          </Badge>
        </CardHeader>

        <CardContent className="space-y-3 px-4 py-0">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(MACHINE_PROFILES) as MachineProfileId[]).map((id) => (
              <Button
                key={id}
                type="button"
                size="xs"
                variant={profile === id ? "default" : "outline"}
                onClick={() => setProfile(id)}
                className="text-[11px]"
              >
                {MACHINE_PROFILES[id].label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="m0-preset-oom"
              onClick={() => {
                setProfile("16gb");
                setIncludeStack(true);
                setVllm05b(0);
                setVllm15b(2);
                setMockPods(0);
              }}
              className="border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)] font-semibold hover:opacity-90"
            >
              Preset: 16GB OOM Trap (2× 1.5B)
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="m0-preset-safe"
              onClick={() => {
                setProfile("16gb");
                setIncludeStack(true);
                setVllm05b(0);
                setVllm15b(0);
                setMockPods(2);
              }}
              className="border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-semibold hover:opacity-90"
            >
              Preset: 16GB Mock Safe (6.36 GB)
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/60 p-2.5">
              <label htmlFor="m0-stack-switch" className="cursor-pointer font-medium text-foreground">
                Prom + Redis + GW
              </label>
              <Switch id="m0-stack-switch" checked={includeStack} onCheckedChange={setIncludeStack} />
            </div>

            <div className="space-y-1 rounded-lg border border-border bg-secondary/60 p-2">
              <label htmlFor="m0-vllm-05b" className="block text-[11px] text-muted-foreground">
                vllm-cpu 0.5B
              </label>
              <input
                id="m0-vllm-05b"
                type="number"
                min={0}
                max={4}
                value={vllm05b}
                onChange={(e) => setVllm05b(clampInt(e.target.value, 0, 4))}
                className="w-full rounded border border-border bg-card px-2 py-0.5 tabular-nums text-foreground"
              />
            </div>

            <div className="space-y-1 rounded-lg border border-border bg-secondary/60 p-2">
              <label htmlFor="m0-vllm-15b" className="block text-[11px] text-muted-foreground">
                vllm-cpu 1.5B
              </label>
              <input
                id="m0-vllm-15b"
                type="number"
                min={0}
                max={4}
                value={vllm15b}
                onChange={(e) => setVllm15b(clampInt(e.target.value, 0, 4))}
                className="w-full rounded border border-border bg-card px-2 py-0.5 tabular-nums text-foreground"
              />
            </div>

            <div className="space-y-1 rounded-lg border border-border bg-secondary/60 p-2">
              <label htmlFor="m0-mock-pods" className="block text-[11px] text-muted-foreground">
                Mock vLLM Pods
              </label>
              <input
                id="m0-mock-pods"
                type="number"
                min={0}
                max={8}
                value={mockPods}
                onChange={(e) => setMockPods(clampInt(e.target.value, 0, 8))}
                className="w-full rounded border border-border bg-card px-2 py-0.5 tabular-nums text-foreground"
              />
            </div>
          </div>

          {/* Stacked RAM Bar */}
          <div className="space-y-1.5">
            <div
              role="img"
              aria-label={`RAM usage ${res.totalRamGb} GB out of ${res.limitRamGb} GB`}
              className="flex h-4 w-full overflow-hidden rounded-full border border-border bg-secondary"
            >
              <div style={{ width: `${pct(res.osKindGb + res.stackGb)}%` }} className="bg-sky-500" title="OS/Kind + Stack" />
              <div style={{ width: `${pct(res.vllm05bGb + res.vllm15bGb)}%` }} className="bg-rose-500" title="vllm-cpu Pods" />
              <div style={{ width: `${pct(res.mockGb)}%` }} className="bg-emerald-500" title="Mock vLLM Pods" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
              <div className="flex flex-wrap gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-sky-500" /> OS+Stack: {(res.osKindGb + res.stackGb).toFixed(2)} GB
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-500" /> vllm-cpu: {(res.vllm05bGb + res.vllm15bGb).toFixed(2)} GB
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Mock: {res.mockGb.toFixed(2)} GB
                </span>
              </div>
              <span>{res.warning}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
