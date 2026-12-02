import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { MetricCell, MetricStrip } from "@/components/ui/metric-strip";
import { Slider } from "@/components/ui/slider";
import { StatusBanner } from "@/components/ui/status-banner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  INC_2026_1111_TIMELINE,
  KEDA_SCALING_SPEC,
  calculateKedaDesiredReplicas,
  computeBurnRate,
  evaluatePrometheusAlerts,
} from "@/engine/m5Observability";
import { useHandbookStore } from "@/store/useHandbookStore";

export function M5ObservabilitySim() {
  const simPreset = useHandbookStore((s) => s.simPreset);
  const [dcgmMode, setDcgmMode] = useState<"decode" | "prefill">("decode");
  const [waitingQueue, setWaitingQueue] = useState(18);
  const [kvUsagePct, setKvUsagePct] = useState(94);
  const [xidFault, setXidFault] = useState(false);
  const [eccDbeFault, setEccDbeFault] = useState(false);
  const [clockThrottle, setClockThrottle] = useState(false);
  const [frameIdx, setFrameIdx] = useState(2);

  useEffect(() => {
    if (!simPreset || simPreset.chapterId !== "m5") return;
    if (simPreset.presetId === "dcgm-prefill") {
      setDcgmMode("prefill");
    } else if (simPreset.presetId === "keda-surge") {
      setWaitingQueue(18);
      setKvUsagePct(94);
      setFrameIdx(2);
    }
  }, [simPreset]);

  const keda = calculateKedaDesiredReplicas({
    currentReplicas: 1,
    waitingQueue,
    kvCacheUsage: kvUsagePct / 100,
  });

  const alerts = evaluatePrometheusAlerts({
    kvCacheUsage: kvUsagePct / 100,
    preemptionsTotal: kvUsagePct >= 90 ? 6 : 0,
    ttftP95Ms: waitingQueue > 5 ? 2950 : 420,
    xidErrors: xidFault ? 31 : 0,
    eccDbeIncrease5m: eccDbeFault ? 1 : 0,
    clockThrottleReasons: clockThrottle ? 4 : 0,
  });

  const liveErrorRatePct =
    waitingQueue > 5 || kvUsagePct > 85 ? 1.44 : waitingQueue > 0 || kvUsagePct > 70 ? 0.3 : 0.05;
  const burnRate = computeBurnRate(liveErrorRatePct, 99.9);
  const frame = INC_2026_1111_TIMELINE[frameIdx];

  return (
    <div className="space-y-4 text-xs">
      {/* 1. DCGM SM_ACTIVE vs DRAM_ACTIVE */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-[var(--tone-cyan)]">
            1. DCGM Profiling: GPU_UTIL Trap vs SM/DRAM
          </h3>
          <Tabs value={dcgmMode} onValueChange={(v) => setDcgmMode(v as "decode" | "prefill")}>
            <TabsList>
              <TabsTrigger value="decode" className="min-h-9 px-2.5 text-xs sm:min-h-7">
                Decode (Batch=1)
              </TabsTrigger>
              <TabsTrigger value="prefill" className="min-h-9 px-2.5 text-xs sm:min-h-7">
                Prefill (Chunk 2048)
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <MetricStrip className="grid-cols-1 sm:grid-cols-3">
          <MetricCell
            label="GPU_UTIL (หลอกตา)"
            value={dcgmMode === "decode" ? "98%" : "99%"}
            tone="amber"
          />
          <MetricCell
            label="SM_ACTIVE"
            value={dcgmMode === "decode" ? "0.18" : "0.86"}
            tone="cyan"
          />
          <MetricCell
            label="DRAM_ACTIVE"
            value={dcgmMode === "decode" ? "0.91 (BW-bound)" : "0.42"}
            tone="emerald"
          />
        </MetricStrip>
      </div>

      {/* 2. KEDA Dual-Trigger */}
      <div className="space-y-3 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-foreground">
            2. Dual-Trigger KEDA ScaledObject{" "}
            <span className="font-mono tabular-nums text-muted-foreground">
              (Burn Rate: {burnRate}×)
            </span>
          </h3>
          <Badge
            tone="emerald"
            data-testid="m5-keda-replicas"
            className="font-mono font-bold tabular-nums"
          >
            Desired: {keda.desired} replicas
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-3 text-[11px] sm:grid-cols-2">
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Waiting Queue (t1={keda.t1})</span>
              <span className="font-mono font-bold tabular-nums text-foreground">{waitingQueue}</span>
            </div>
            <Slider
              data-testid="m5-waiting-slider"
              aria-label="Waiting queue depth"
              min={0}
              max={25}
              step={1}
              value={[waitingQueue]}
              onValueChange={([v]) => setWaitingQueue(v)}
            />
            <div className="flex justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
              <span>0</span>
              <span>25</span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">KV Usage (t2={keda.t2})</span>
              <span className="font-mono font-bold tabular-nums text-foreground">{kvUsagePct}%</span>
            </div>
            <Slider
              aria-label="KV cache usage percentage"
              min={10}
              max={100}
              step={1}
              value={[kvUsagePct]}
              onValueChange={([v]) => setKvUsagePct(v)}
            />
            <div className="flex justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
              <span>10%</span>
              <span>100%</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
            <label htmlFor="m5-fault-xid" className="min-w-0 cursor-pointer leading-tight text-foreground">
              <span className="block font-medium">XID Error</span>
              <code className="block truncate font-mono text-[9.5px] text-muted-foreground">DCGM_FI_DEV_XID_ERRORS</code>
            </label>
            <Switch
              id="m5-fault-xid"
              data-testid="m5-fault-xid"
              checked={xidFault}
              onCheckedChange={setXidFault}
            />
          </div>
          <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
            <label htmlFor="m5-fault-ecc" className="min-w-0 cursor-pointer leading-tight text-foreground">
              <span className="block font-medium">ECC DBE</span>
              <code className="block truncate font-mono text-[9.5px] text-muted-foreground">DCGM_FI_DEV_ECC_DBE_VOL_TOTAL</code>
            </label>
            <Switch
              id="m5-fault-ecc"
              data-testid="m5-fault-ecc"
              checked={eccDbeFault}
              onCheckedChange={setEccDbeFault}
            />
          </div>
          <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
            <label htmlFor="m5-fault-throttle" className="min-w-0 cursor-pointer leading-tight text-foreground">
              <span className="block font-medium">Clock Throttle</span>
              <code className="block truncate font-mono text-[9.5px] text-muted-foreground">DCGM_FI_DEV_CLOCK_THROTTLE_REASONS</code>
            </label>
            <Switch
              id="m5-fault-throttle"
              data-testid="m5-fault-throttle"
              checked={clockThrottle}
              onCheckedChange={setClockThrottle}
            />
          </div>
        </div>

        <p data-testid="m5-keda-damping" className="font-mono text-[10px] tabular-nums text-muted-foreground">
          Scale-Down Damping: stabilizationWindowSeconds={KEDA_SCALING_SPEC.stabilizationWindowSeconds}s (3→1 anti-flapping, {KEDA_SCALING_SPEC.scaleDownPodsPerMin} pod/60s) · cooldownPeriod={KEDA_SCALING_SPEC.cooldownPeriodSec}s (1→0 only)
        </p>

        {alerts.length === 0 ? (
          <StatusBanner tone="emerald" className="text-[11px] font-medium">
            Alerts: NONE (Within 99.9% SLO)
          </StatusBanner>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {alerts.map((a) => (
              <Badge
                key={a}
                tone={a.endsWith("Warning") ? "amber" : "rose"}
                className="font-mono text-[10px] font-semibold"
              >
                {a}
              </Badge>
            ))}
          </div>
        )}
      </div>

      {/* 3. INC-2026-1111 Chaos Timeline Scrubber */}
      <div className="space-y-2.5 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-foreground">3. INC-2026-1111 Chaos Timeline Scrubber</h3>
          <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--tone-cyan)]">
            {frame.time} · {frame.label}
          </span>
        </div>

        <Slider
          data-testid="m5-timeline-slider"
          aria-label="INC-2026-1111 incident timeline scrubber"
          min={0}
          max={INC_2026_1111_TIMELINE.length - 1}
          step={1}
          value={[frameIdx]}
          onValueChange={([v]) => setFrameIdx(v)}
        />

        <MetricStrip className="grid-cols-2 sm:grid-cols-3">
          <MetricCell label="Pods" value={frame.replicas} tone="neutral" />
          <MetricCell label="Queue" value={frame.waitingQueue} tone="neutral" />
          <MetricCell label="APC Hit" value={`${frame.apcHitPct}%`} tone="emerald" />
          <MetricCell label="KV Usage" value={`${Math.round(frame.kvCacheUsage * 100)}%`} tone="amber" />
          <MetricCell label="TTFT" value={`${frame.ttftP95Ms}ms`} tone="rose" />
          <MetricCell label="Preempts" value={frame.preemptions} tone="rose" />
        </MetricStrip>

        <p className="text-[11px] leading-relaxed text-muted-foreground">{frame.summary}</p>
      </div>
    </div>
  );
}
