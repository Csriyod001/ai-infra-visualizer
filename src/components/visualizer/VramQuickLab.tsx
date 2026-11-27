import { useState } from "react";
import { MODEL_CATALOG, calculateVramSizing } from "@/engine/vram";

interface Preset {
  id: string;
  label: string;
  modelKey: keyof typeof MODEL_CATALOG;
  weightPrecision: string;
  kvPrecision: string;
  gpuVramGb: number;
  gpuMemoryUtilization: number;
  enforceEager: boolean;
}

const PRESETS: Preset[] = [
  { id: "llama-fp16", label: "Llama-3.1-8B FP16 (L4)", modelKey: "meta-llama/Llama-3.1-8B-Instruct", weightPrecision: "fp16", kvPrecision: "fp16", gpuVramGb: 24, gpuMemoryUtilization: 1.0, enforceEager: false },
  { id: "qwen-bf16", label: "Qwen2.5-7B BF16 (L4)", modelKey: "Qwen/Qwen2.5-7B-Instruct", weightPrecision: "bf16", kvPrecision: "fp16", gpuVramGb: 24, gpuMemoryUtilization: 0.85, enforceEager: false },
  { id: "qwen-awq", label: "Qwen2.5-7B AWQ (L4)", modelKey: "Qwen/Qwen2.5-7B-Instruct", weightPrecision: "int4_awq", kvPrecision: "fp16", gpuVramGb: 24, gpuMemoryUtilization: 0.92, enforceEager: false },
  { id: "rtx4050", label: "Qwen2.5-3B AWQ (RTX 4050 6GB)", modelKey: "Qwen/Qwen2.5-3B-Instruct", weightPrecision: "int4_awq", kvPrecision: "fp8", gpuVramGb: 6, gpuMemoryUtilization: 0.85, enforceEager: true },
];

export function VramQuickLab() {
  const [presetId, setPresetId] = useState("qwen-awq");
  const [seqLen, setSeqLen] = useState(4096);
  const [concurrency, setConcurrency] = useState(32);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[2];
  const spec = MODEL_CATALOG[preset.modelKey];

  const res = calculateVramSizing(spec, {
    weightPrecision: preset.weightPrecision,
    kvPrecision: preset.kvPrecision,
    seqLen,
    concurrentSeqs: concurrency,
    gpuVramGb: preset.gpuVramGb,
    gpuMemoryUtilization: preset.gpuMemoryUtilization,
    enforceEager: preset.enforceEager,
  });

  const usableGb = preset.gpuVramGb * preset.gpuMemoryUtilization;
  const pct = (v: number) => Math.min(100, (v / preset.gpuVramGb) * 100);

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
            Interactive VRAM Sizing Preview (vram_calculator.py parity)
          </h3>
          <p className="text-[11px] text-[var(--muted)]">
            เลือกโมเดลและปรับ Concurrency เพื่อดูผลกระทบต่อ GQA KV-Cache และจุด OOM
          </p>
        </div>
        <span
          data-testid="vram-status-badge"
          className={`rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
            res.fitsGpu
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
              : "border-rose-500/40 bg-rose-500/15 text-rose-400"
          }`}
        >
          {res.fitsGpu ? `FITS GPU (Max C=${res.maxConcurrentSeqsOnGpu})` : `OOM (${res.totalVramGb} > ${usableGb.toFixed(1)} GB)`}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            data-testid={`preset-${p.id}`}
            onClick={() => {
              setPresetId(p.id);
              if (p.id === "llama-fp16" || p.id === "qwen-bf16") setSeqLen(8192);
              else if (p.id === "rtx4050") setSeqLen(2048);
              else setSeqLen(4096);
            }}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              presetId === p.id
                ? "border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)]"
                : "border-[var(--border)] bg-[var(--elevated)] text-[var(--muted)] hover:text-[var(--fg)]"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <label className="space-y-1 block">
          <div className="flex justify-between font-medium">
            <span className="text-[var(--muted)]">Concurrency (C)</span>
            <span className="tabular-nums font-bold">{concurrency} seqs</span>
          </div>
          <input
            data-testid="vram-concurrency-slider"
            type="range"
            min={1}
            max={64}
            value={concurrency}
            onChange={(e) => setConcurrency(Number(e.target.value))}
            className="w-full accent-sky-400"
          />
        </label>

        <label className="space-y-1 block">
          <div className="flex justify-between font-medium">
            <span className="text-[var(--muted)]">Sequence Length (S)</span>
            <span className="tabular-nums font-bold">{seqLen.toLocaleString()} tok</span>
          </div>
          <select
            value={seqLen}
            onChange={(e) => setSeqLen(Number(e.target.value))}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--elevated)] px-2.5 py-1 text-xs text-[var(--fg)]"
          >
            <option value={2048}>2,048 tokens</option>
            <option value={4096}>4,096 tokens</option>
            <option value={8192}>8,192 tokens</option>
          </select>
        </label>
      </div>

      {/* Stacked VRAM Bar */}
      <div className="space-y-1.5">
        <div className="flex h-4 w-full overflow-hidden rounded-full border border-[var(--border)] bg-[var(--elevated)]">
          <div style={{ width: `${pct(res.weightsGb)}%` }} className="bg-sky-500" title={`Weights: ${res.weightsGb} GB`} />
          <div style={{ width: `${pct(res.kvCacheGb)}%` }} className="bg-emerald-500" title={`KV-Cache: ${res.kvCacheGb} GB`} />
          <div style={{ width: `${pct(res.overheadGb)}%` }} className="bg-amber-500" title={`Overhead: ${res.overheadGb} GB`} />
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] text-[var(--muted)] tabular-nums">
          <span><b className="text-sky-400">Weights:</b> {res.weightsGb} GB</span>
          <span><b className="text-emerald-400">KV-Cache:</b> {res.kvCacheGb} GB</span>
          <span><b className="text-amber-400">Overhead:</b> {res.overheadGb} GB</span>
          <span className="ml-auto font-bold text-[var(--fg)]">Total: {res.totalVramGb} / {preset.gpuVramGb} GB</span>
        </div>
      </div>
    </div>
  );
}
