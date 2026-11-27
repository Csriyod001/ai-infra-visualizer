import { useState } from "react";
import { computeKvPool, computeUnitEconomics, simulatePagedAttention } from "@/engine/m3Vllm";

export function M3PagedAttentionSim() {
  const [config, setConfig] = useState<"A" | "C">("C");
  const [enableApc, setEnableApc] = useState(true);
  const [activeSeqs, setActiveSeqs] = useState(16);
  const [utilPct, setUtilPct] = useState(50);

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
    peakTps: isAwq ? 1450 : 390,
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
          : "bg-[var(--elevated)] border border-[var(--border)]";

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
              PagedAttention 16-Tok KV Blocks &amp; vLLM V1 RECOMPUTE
            </h3>
            <p className="text-[11px] text-[var(--muted)] tabular-nums">
              KV Pool: <b>{kvPool.kvPoolGb.toFixed(2)} GB</b> (~{Math.round(kvPool.kvTokens / 1000)}k tokens) · V1 ใช้ RECOMPUTE (ยกเลิก SWAP แล้ว)
            </p>
          </div>
          <span
            data-testid="m3-kv-badge"
            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
              pa.preemptions > 0
                ? "border-rose-500/40 bg-rose-500/15 text-rose-400"
                : "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
            }`}
          >
            {pa.preemptions > 0 ? `RECOMPUTE Preemptions: ${pa.preemptions}` : `KV Usage: ${pa.kvUsagePct}%`}
          </span>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            data-testid="m3-config-a"
            onClick={() => {
              setConfig("A");
              setEnableApc(false);
            }}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
              config === "A" ? "border-rose-500/50 bg-rose-500/15 text-rose-400" : "border-[var(--border)] bg-[var(--elevated)] text-[var(--muted)]"
            }`}
          >
            Config A: BF16 (--no-enable-prefix-caching)
          </button>
          <button
            type="button"
            data-testid="m3-config-c"
            onClick={() => {
              setConfig("C");
              setEnableApc(true);
            }}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
              config === "C" ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-400" : "border-[var(--border)] bg-[var(--elevated)] text-[var(--muted)]"
            }`}
          >
            Config C: AWQ + util 0.92 + APC (4.76× Pool)
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Active Sequences</span>
              <span className="font-bold tabular-nums">{activeSeqs} reqs</span>
            </div>
            <input type="range" min={1} max={32} value={activeSeqs} onChange={(e) => setActiveSeqs(Number(e.target.value))} className="w-full accent-sky-400" />
          </label>
          <label className="flex items-center gap-2 pt-3 cursor-pointer">
            <input data-testid="m3-apc-toggle" type="checkbox" checked={enableApc} onChange={(e) => setEnableApc(e.target.checked)} className="accent-emerald-400" />
            <span>Enable Automatic Prefix Caching (V1 Default)</span>
          </label>
        </div>

        {/* Physical KV Block Grid */}
        <div className="grid grid-cols-16 gap-1 rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2.5">
          {pa.blocks.map((st, idx) => (
            <div key={idx} className={`h-3.5 rounded-xs ${blockColor(st)}`} title={`Block #${idx}: ${st}`} />
          ))}
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> Shared APC Prefix</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-xs bg-sky-500" /> Unique Suffix/Decode</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-xs bg-rose-500" /> Preempted (RECOMPUTE)</span>
        </div>
      </div>

      {/* FinOps Unit Economics */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold">Unit Economics (vs $0.60 / 1M Managed API)</span>
          <span data-testid="m3-breakeven" className="font-bold text-emerald-400 tabular-nums">
            Break-even: {econ.breakEvenPct}%
          </span>
        </div>
        <label className="block space-y-1">
          <div className="flex justify-between">
            <span className="text-[var(--muted)]">24h Fleet Utilization</span>
            <span className="font-bold tabular-nums">{utilPct}%</span>
          </div>
          <input type="range" min={10} max={100} value={utilPct} onChange={(e) => setUtilPct(Number(e.target.value))} className="w-full accent-emerald-400" />
        </label>
        <div className="flex justify-between text-[11px] tabular-nums text-[var(--muted)]">
          <span>Self-Hosted Cost: <b className="text-[var(--fg)]">${econ.costPer1M.toFixed(2)} / 1M tok</b></span>
          <span className={econ.savingsPct >= 0 ? "text-emerald-400 font-bold" : "text-rose-400 font-bold"}>
            {econ.savingsPct >= 0 ? `ประหยัด ${econ.savingsPct}%` : `แพงกว่า API ${Math.abs(econ.savingsPct)}%`}
          </span>
        </div>
      </div>
    </div>
  );
}
