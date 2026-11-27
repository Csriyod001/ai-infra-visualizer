import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { computeKvPool, computeUnitEconomics, simulatePagedAttention } from "@/engine/m3Vllm";
import { useHandbookStore } from "@/store/useHandbookStore";

export function M3PagedAttentionSim() {
  const simPreset = useHandbookStore((s) => s.simPreset);
  const [config, setConfig] = useState<"A" | "C">("C");
  const [enableApc, setEnableApc] = useState(true);
  const [activeSeqs, setActiveSeqs] = useState(16);
  const [utilPct, setUtilPct] = useState(50);

  useEffect(() => {
    if (!simPreset || simPreset.chapterId !== "m3") return;
    if (simPreset.presetId === "config-a") {
      setConfig("A");
      setEnableApc(false);
      setActiveSeqs(20);
    } else if (simPreset.presetId === "config-c") {
      setConfig("C");
      setEnableApc(true);
      setActiveSeqs(16);
    }
  }, [simPreset]);

  const isAwq = config === "C";
  const totalBlocks = isAwq ? 64 : 16;
  const kvPool = computeKvPool({
    vramGb: 24,
    gpuUtil: isAwq ? 0.92 : 0.85,
    weightsGb: isAwq ? 4.42 : 15.24,
    overheadGb: isAwq ? 1.66 : 1.8,
    kvBytesPerToken: 57344,
  });

  const pa = simulatePagedAttention({
    totalBlocks,
    activeSeqs,
    sharedPrefixBlocks: 8,
    uniqueBlocksPerSeq: 2,
    enableApc,
  });

  const econ = computeUnitEconomics({
    gpuHourlyUsd: 0.85,
    peakTps: isAwq ? 1450 : 420,
    utilizationPct: utilPct,
    apiPricePer1M: 0.6,
  });

  const blockColor = (s: string) =>
    s === "shared"
      ? "bg-emerald-500"
      : s === "unique"
        ? "bg-sky-500"
        : s === "preempted"
          ? "bg-rose-500"
          : "bg-secondary border border-border";

  return (
    <div className="space-y-4">
      <Card className="gap-3 py-4">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-0">
          <div>
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-[var(--tone-cyan)]">
              PagedAttention 16-Tok KV Blocks &amp; vLLM V1 RECOMPUTE
            </CardTitle>
            <CardDescription className="text-[11px] tabular-nums">
              KV Pool: <b>{kvPool.kvPoolGb.toFixed(2)} GB</b> (~{Math.round(kvPool.kvTokens / 1000)}k tokens) · V1 ใช้ RECOMPUTE (ยกเลิก SWAP แล้ว)
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            data-testid="m3-kv-badge"
            className={
              pa.preemptions > 0
                ? "border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)] font-bold tabular-nums"
                : "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-bold tabular-nums"
            }
          >
            {pa.preemptions > 0 ? `RECOMPUTE Preemptions: ${pa.preemptions}` : `KV Usage: ${pa.kvUsagePct}%`}
          </Badge>
        </CardHeader>

        <CardContent className="space-y-3 px-4 py-0">
          <div className="flex flex-wrap gap-2 text-xs">
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="m3-config-a"
              onClick={() => {
                setConfig("A");
                setEnableApc(false);
              }}
              className={
                config === "A"
                  ? "border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)] font-semibold"
                  : "text-muted-foreground"
              }
            >
              Config A: BF16 (--no-enable-prefix-caching)
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="m3-config-c"
              onClick={() => {
                setConfig("C");
                setEnableApc(true);
              }}
              className={
                config === "C"
                  ? "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-semibold"
                  : "text-muted-foreground"
              }
            >
              Config C: AWQ + util 0.92 + APC (4.76× Pool)
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Active Sequences</span>
                <span className="font-bold tabular-nums">{activeSeqs} reqs</span>
              </div>
              <Slider
                aria-label="Active sequences"
                min={1}
                max={32}
                step={1}
                value={[activeSeqs]}
                onValueChange={([v]) => setActiveSeqs(v)}
              />
            </div>

            <div className="flex items-center gap-2.5 pt-2">
              <Switch
                id="m3-apc-switch"
                data-testid="m3-apc-toggle"
                checked={enableApc}
                onCheckedChange={setEnableApc}
              />
              <label htmlFor="m3-apc-switch" className="cursor-pointer font-medium">
                Enable Automatic Prefix Caching (V1 Default)
              </label>
            </div>
          </div>

          {/* Physical KV Block Grid */}
          <div
            role="img"
            aria-label={`Physical KV block grid: ${totalBlocks} blocks, ${pa.kvUsagePct}% used, ${pa.preemptions} preemptions`}
            className="grid grid-cols-16 gap-1 rounded-lg border border-border bg-[var(--code-bg)] p-2.5"
          >
            {pa.blocks.map((st, idx) => (
              <div key={idx} className={`h-3.5 rounded-xs ${blockColor(st)}`} title={`Block #${idx}: ${st}`} />
            ))}
          </div>

          <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> Shared APC Prefix
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-sky-500" /> Unique Suffix/Decode
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" /> Preempted (RECOMPUTE)
            </span>
          </div>
        </CardContent>
      </Card>

      {/* FinOps Unit Economics */}
      <Card className="gap-2.5 py-4 text-xs">
        <CardHeader className="flex flex-row items-center justify-between px-4 py-0">
          <CardTitle className="text-xs font-bold">Unit Economics (vs $0.60 / 1M Managed API)</CardTitle>
          <span
            data-testid="m3-breakeven"
            className={`font-bold tabular-nums ${
              econ.breakEvenPct > 75
                ? "text-[var(--tone-rose)]"
                : econ.breakEvenPct > 50
                  ? "text-[var(--tone-amber)]"
                  : "text-[var(--tone-emerald)]"
            }`}
          >
            Break-even: {econ.breakEvenPct}%
          </span>
        </CardHeader>
        <CardContent className="space-y-2.5 px-4 py-0">
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">24h Fleet Utilization</span>
              <span className="font-bold tabular-nums">{utilPct}%</span>
            </div>
            <Slider
              aria-label="24 hour fleet utilization percentage"
              min={10}
              max={100}
              step={1}
              value={[utilPct]}
              onValueChange={([v]) => setUtilPct(v)}
            />
          </div>
          <div className="flex justify-between text-[11px] tabular-nums text-muted-foreground">
            <span>
              Self-Hosted Cost: <b className="text-foreground">${econ.costPer1M.toFixed(2)} / 1M tok</b>
            </span>
            <span className={econ.savingsPct >= 0 ? "font-bold text-[var(--tone-emerald)]" : "font-bold text-[var(--tone-rose)]"}>
              {econ.savingsPct >= 0 ? `ประหยัด ${econ.savingsPct}%` : `แพงกว่า API ${Math.abs(econ.savingsPct)}%`}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
