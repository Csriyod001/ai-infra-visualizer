import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetricCell, MetricStrip } from "@/components/ui/metric-strip";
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
      ? "bg-[var(--tone-emerald)]"
      : s === "unique"
        ? "bg-[var(--tone-cyan)]"
        : s === "preempted"
          ? "bg-[var(--tone-rose)]"
          : "bg-secondary border border-border";

  return (
    <div className="space-y-4">
      {/* 1. PagedAttention KV Blocks */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--tone-cyan)]">
              PagedAttention 16-Tok KV Blocks &amp; vLLM V1 RECOMPUTE
            </h3>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
              KV Pool: <b className="text-foreground">{kvPool.kvPoolGb.toFixed(2)} GB</b> (~
              {Math.round(kvPool.kvTokens / 1000)}k tokens) · V1 ใช้ RECOMPUTE (ยกเลิก SWAP แล้ว)
            </p>
          </div>
          <Badge
            tone={pa.preemptions > 0 ? "rose" : "emerald"}
            data-testid="m3-kv-badge"
            className="font-mono font-bold tabular-nums"
          >
            {pa.preemptions > 0 ? `RECOMPUTE Preemptions: ${pa.preemptions}` : `KV Usage: ${pa.kvUsagePct}%`}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={config === "A" ? "default" : "outline"}
            data-testid="m3-config-a"
            onClick={() => {
              setConfig("A");
              setEnableApc(false);
            }}
            className="h-9 text-xs font-semibold sm:h-8"
          >
            Config A: BF16 (--no-enable-prefix-caching)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={config === "C" ? "default" : "outline"}
            data-testid="m3-config-c"
            onClick={() => {
              setConfig("C");
              setEnableApc(true);
            }}
            className="h-9 text-xs font-semibold sm:h-8"
          >
            Config C: AWQ + util 0.92 + APC (4.76× Pool)
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Active Sequences</span>
              <span className="font-mono font-bold tabular-nums text-foreground">{activeSeqs} reqs</span>
            </div>
            <Slider
              aria-label="Active sequences"
              min={1}
              max={32}
              step={1}
              value={[activeSeqs]}
              onValueChange={([v]) => setActiveSeqs(v)}
            />
            <div className="flex justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
              <span>1 req</span>
              <span>32 reqs</span>
            </div>
          </div>

          <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
            <label htmlFor="m3-apc-switch" className="cursor-pointer font-medium text-foreground">
              Automatic Prefix Caching (V1 Default)
            </label>
            <Switch
              id="m3-apc-switch"
              data-testid="m3-apc-toggle"
              checked={enableApc}
              onCheckedChange={setEnableApc}
            />
          </div>
        </div>

        {/* Physical KV Block Grid */}
        <div
          role="img"
          aria-label={`Physical KV block grid: ${totalBlocks} blocks, ${pa.kvUsagePct}% used, ${pa.preemptions} preemptions`}
          className="grid grid-cols-16 gap-1 rounded-[var(--radius-container)] border border-border bg-[var(--code-bg)] p-2.5"
        >
          {pa.blocks.map((st, idx) => (
            <div
              key={idx}
              className={`h-3.5 rounded-[2px] ${blockColor(st)}`}
              title={`Block #${idx}: ${st}`}
            />
          ))}
        </div>

        <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--tone-emerald)]" /> Shared APC Prefix
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--tone-cyan)]" /> Unique Suffix/Decode
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--tone-rose)]" /> Preempted (RECOMPUTE)
          </span>
        </div>
      </div>

      {/* 2. FinOps Unit Economics */}
      <div className="space-y-3 border-t border-border pt-4 text-xs">
        <h4 className="text-xs font-bold text-foreground">
          Unit Economics (vs $0.60 / 1M Managed API)
        </h4>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">24h Fleet Utilization</span>
            <span className="font-mono font-bold tabular-nums text-foreground">{utilPct}%</span>
          </div>
          <Slider
            aria-label="24 hour fleet utilization percentage"
            min={10}
            max={100}
            step={1}
            value={[utilPct]}
            onValueChange={([v]) => setUtilPct(v)}
          />
          <div className="flex justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
            <span>10%</span>
            <span>100%</span>
          </div>
        </div>

        <MetricStrip className="grid-cols-1 sm:grid-cols-3">
          <MetricCell
            label="Break-even"
            value={<span data-testid="m3-breakeven">Break-even: {econ.breakEvenPct}%</span>}
            tone={econ.breakEvenPct > 75 ? "rose" : econ.breakEvenPct > 50 ? "amber" : "emerald"}
          />
          <MetricCell
            label="Self-Hosted Cost"
            value={`$${econ.costPer1M.toFixed(2)} / 1M`}
            tone="neutral"
          />
          <MetricCell
            label="vs Managed API"
            value={
              econ.savingsPct >= 0
                ? `ประหยัด ${econ.savingsPct}%`
                : `แพงกว่า API ${Math.abs(econ.savingsPct)}%`
            }
            tone={econ.savingsPct >= 0 ? "emerald" : "rose"}
          />
        </MetricStrip>
      </div>
    </div>
  );
}
