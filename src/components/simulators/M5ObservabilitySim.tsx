import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  INC_2026_1111_TIMELINE,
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
  });

  const liveErrorRatePct =
    waitingQueue > 5 || kvUsagePct > 85 ? 1.44 : waitingQueue > 0 || kvUsagePct > 70 ? 0.3 : 0.05;
  const burnRate = computeBurnRate(liveErrorRatePct, 99.9);
  const frame = INC_2026_1111_TIMELINE[frameIdx];

  return (
    <div className="space-y-4">
      {/* 1. DCGM SM_ACTIVE vs DRAM_ACTIVE */}
      <Card className="gap-2.5 py-4 text-xs">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-0">
          <CardTitle className="text-xs font-bold text-[var(--tone-cyan)]">
            1. DCGM Profiling: GPU_UTIL Trap vs SM/DRAM
          </CardTitle>
          <Tabs value={dcgmMode} onValueChange={(v) => setDcgmMode(v as "decode" | "prefill")}>
            <TabsList className="h-7">
              <TabsTrigger
                value="decode"
                className="h-6 px-2 text-[11px] font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                Decode (Batch=1)
              </TabsTrigger>
              <TabsTrigger
                value="prefill"
                className="h-6 px-2 text-[11px] font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                Prefill (Chunk 2048)
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className="grid grid-cols-3 gap-2 px-4 py-0 text-center tabular-nums">
          <div className="rounded-lg border border-border bg-secondary/60 p-2">
            <div className="text-[10px] text-muted-foreground">GPU_UTIL (หลอกตา)</div>
            <div className="font-bold text-[var(--tone-amber)]">{dcgmMode === "decode" ? "98%" : "99%"}</div>
          </div>
          <div className="rounded-lg border border-border bg-secondary/60 p-2">
            <div className="text-[10px] text-muted-foreground">SM_ACTIVE</div>
            <div className="font-bold text-[var(--tone-cyan)]">{dcgmMode === "decode" ? "0.18" : "0.86"}</div>
          </div>
          <div className="rounded-lg border border-border bg-secondary/60 p-2">
            <div className="text-[10px] text-muted-foreground">DRAM_ACTIVE</div>
            <div className="font-bold text-[var(--tone-emerald)]">{dcgmMode === "decode" ? "0.91 (BW-bound)" : "0.42"}</div>
          </div>
        </CardContent>
      </Card>

      {/* 2. KEDA Dual-Trigger */}
      <Card className="gap-2.5 py-4 text-xs">
        <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 py-0">
          <CardTitle className="text-xs font-bold">
            2. Dual-Trigger KEDA ScaledObject (Burn Rate: {burnRate}×)
          </CardTitle>
          <Badge
            variant="outline"
            data-testid="m5-keda-replicas"
            className="border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-bold tabular-nums"
          >
            Desired: {keda.desired} replicas
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3 px-4 py-0">
          <div className="grid grid-cols-1 gap-3 text-[11px] sm:grid-cols-2">
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Waiting Queue (t1={keda.t1})</span>
                <span className="font-bold tabular-nums">{waitingQueue}</span>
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
            </div>

            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">KV Usage (t2={keda.t2})</span>
                <span className="font-bold tabular-nums">{kvUsagePct}%</span>
              </div>
              <Slider
                aria-label="KV cache usage percentage"
                min={10}
                max={100}
                step={1}
                value={[kvUsagePct]}
                onValueChange={([v]) => setKvUsagePct(v)}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {alerts.length === 0 ? (
              <span className="text-[11px] font-medium text-[var(--tone-emerald)]">
                Alerts: NONE (Within 99.9% SLO)
              </span>
            ) : (
              alerts.map((a) => (
                <Badge
                  key={a}
                  variant="outline"
                  className="border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)] text-[10px] font-semibold"
                >
                  {a}
                </Badge>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* 3. INC-2026-1111 Chaos Timeline Scrubber */}
      <Card className="gap-2.5 py-4 text-xs">
        <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 py-0">
          <CardTitle className="text-xs font-bold">3. INC-2026-1111 Chaos Timeline Scrubber</CardTitle>
          <span className="font-mono text-[11px] font-semibold text-[var(--tone-cyan)]">
            {frame.time} · {frame.label}
          </span>
        </CardHeader>
        <CardContent className="space-y-2.5 px-4 py-0">
          <Slider
            data-testid="m5-timeline-slider"
            aria-label="INC-2026-1111 incident timeline scrubber"
            min={0}
            max={INC_2026_1111_TIMELINE.length - 1}
            step={1}
            value={[frameIdx]}
            onValueChange={([v]) => setFrameIdx(v)}
          />
          <div className="grid grid-cols-2 gap-2 text-center text-[11px] tabular-nums sm:grid-cols-3">
            <div className="rounded-md border border-border bg-secondary/60 p-1.5">
              Pods: <b>{frame.replicas}</b>
            </div>
            <div className="rounded-md border border-border bg-secondary/60 p-1.5">
              Queue: <b>{frame.waitingQueue}</b>
            </div>
            <div className="rounded-md border border-border bg-secondary/60 p-1.5">
              APC Hit: <b>{frame.apcHitPct}%</b>
            </div>
            <div className="rounded-md border border-border bg-secondary/60 p-1.5">
              KV: <b>{Math.round(frame.kvCacheUsage * 100)}%</b>
            </div>
            <div className="rounded-md border border-border bg-secondary/60 p-1.5">
              TTFT: <b>{frame.ttftP95Ms}ms</b>
            </div>
            <div className="rounded-md border border-border bg-secondary/60 p-1.5">
              Preempts: <b>{frame.preemptions}</b>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">{frame.summary}</p>
        </CardContent>
      </Card>
    </div>
  );
}
