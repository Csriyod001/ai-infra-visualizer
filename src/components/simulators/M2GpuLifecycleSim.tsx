import { useState } from "react";
import { MODEL_CATALOG, calculateVramSizing } from "@/engine/vram";

const PRESETS = [
  { id: "llama-fp16", label: "Llama-3.1-8B FP16", modelKey: "meta-llama/Llama-3.1-8B-Instruct", weightPrecision: "fp16", kvPrecision: "fp16", gpuVramGb: 24, gpuMemoryUtilization: 1.0, enforceEager: false },
  { id: "qwen-bf16", label: "Qwen2.5-7B BF16", modelKey: "Qwen/Qwen2.5-7B-Instruct", weightPrecision: "bf16", kvPrecision: "fp16", gpuVramGb: 24, gpuMemoryUtilization: 0.85, enforceEager: false },
  { id: "qwen-awq", label: "Qwen2.5-7B AWQ", modelKey: "Qwen/Qwen2.5-7B-Instruct", weightPrecision: "int4_awq", kvPrecision: "fp16", gpuVramGb: 24, gpuMemoryUtilization: 0.92, enforceEager: false },
  { id: "rtx4050", label: "RTX 4050 (3B AWQ)", modelKey: "Qwen/Qwen2.5-3B-Instruct", weightPrecision: "int4_awq", kvPrecision: "fp8", gpuVramGb: 6, gpuMemoryUtilization: 0.85, enforceEager: true },
] as const;

const LIFECYCLE_PHASES = [
  { id: "boot", label: "1. Boot & Model Load", desc: "startupProbe ระงับ livenessProbe จนกว่าโหลดโมเดลเข้า VRAM เสร็จ" },
  { id: "ready", label: "2. Ready (/readyz 200)", desc: "readinessProbe ผ่าน — Kubelet เพิ่ม Pod เข้า EndpointSlice รับทราฟฟิก" },
  { id: "drain", label: "3. SIGTERM + preStop 5s", desc: "หยุดรับคำขอใหม่และรอ 5s ให้สตรีมเก่าจบครบ ลด 502 จาก 4.8% → 0.0%" },
] as const;

export function M2GpuLifecycleSim() {
  const [presetId, setPresetId] = useState<string>("qwen-awq");
  const [seqLen, setSeqLen] = useState(4096);
  const [concurrency, setConcurrency] = useState(32);
  const [replicas, setReplicas] = useState(1);
  const [enforceEager, setEnforceEager] = useState(false);

  const [phaseIdx, setPhaseIdx] = useState(0);
  const [noStartupProbe, setNoStartupProbe] = useState(false);
  const [zeroSpareSurge, setZeroSpareSurge] = useState(false);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[2];
  const res = calculateVramSizing(MODEL_CATALOG[preset.modelKey], {
    weightPrecision: preset.weightPrecision,
    kvPrecision: preset.kvPrecision,
    seqLen,
    concurrentSeqs: concurrency,
    gpuVramGb: preset.gpuVramGb,
    gpuMemoryUtilization: preset.gpuMemoryUtilization,
    numReplicas: replicas,
    enforceEager: preset.id === "rtx4050" ? true : enforceEager,
  });

  const usableGb = preset.gpuVramGb * preset.gpuMemoryUtilization;
  const pct = (v: number) => Math.min(100, (v / preset.gpuVramGb) * 100);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
            GQA VRAM Sizing &amp; Time-Slicing (--enforce-eager)
          </h3>
          <span
            data-testid="vram-status-badge"
            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
              res.fitsGpu ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400" : "border-rose-500/40 bg-rose-500/15 text-rose-400"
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
                setSeqLen(p.id === "llama-fp16" || p.id === "qwen-bf16" ? 8192 : p.id === "rtx4050" ? 2048 : 4096);
              }}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                presetId === p.id ? "border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)]" : "border-[var(--border)] bg-[var(--elevated)] text-[var(--muted)]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <label className="space-y-1 col-span-2">
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Concurrency (C)</span>
              <span className="font-bold tabular-nums">{concurrency} seqs</span>
            </div>
            <input data-testid="vram-concurrency-slider" type="range" min={1} max={64} value={concurrency} onChange={(e) => setConcurrency(Number(e.target.value))} className="w-full accent-sky-400" />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--muted)] block">Seq Len (S)</span>
            <select value={seqLen} onChange={(e) => setSeqLen(Number(e.target.value))} className="w-full rounded border border-[var(--border)] bg-[var(--elevated)] px-2 py-1">
              <option value={2048}>2,048</option>
              <option value={4096}>4,096</option>
              <option value={8192}>8,192</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[var(--muted)] block">Time-Slice Pods</span>
            <div className="flex items-center gap-2">
              <input type="number" min={1} max={4} value={replicas} onChange={(e) => setReplicas(Math.min(4, Math.max(1, Number(e.target.value))))} className="w-12 rounded border border-[var(--border)] bg-[var(--elevated)] px-2 py-1 tabular-nums" />
              <label className="flex items-center gap-1 text-[11px]">
                <input type="checkbox" checked={enforceEager} onChange={(e) => setEnforceEager(e.target.checked)} className="accent-emerald-400" />
                eager
              </label>
            </div>
          </label>
        </div>

        <div className="space-y-1.5">
          <div className="flex h-4 w-full overflow-hidden rounded-full border border-[var(--border)] bg-[var(--elevated)]">
            <div style={{ width: `${pct(res.weightsGb)}%` }} className="bg-sky-500" />
            <div style={{ width: `${pct(res.kvCacheGb)}%` }} className="bg-emerald-500" />
            <div style={{ width: `${pct(res.overheadGb)}%` }} className="bg-amber-500" />
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-[var(--muted)] tabular-nums">
            <span><b className="text-sky-400">Weights:</b> {res.weightsGb} GB</span>
            <span><b className="text-emerald-400">KV-Cache:</b> {res.kvCacheGb} GB</span>
            <span><b className="text-amber-400">Overhead:</b> {res.overheadGb} GB</span>
            <span className="ml-auto font-bold text-[var(--fg)]">Total: {res.totalVramGb} / {preset.gpuVramGb} GB</span>
          </div>
        </div>
      </div>

      {/* K8s 3-Tier Probes & RollingUpdate */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2.5 text-xs">
        <div className="font-bold">Kubernetes 3-Tier Probes &amp; Zero-Spare-GPU Chaos</div>
        <div className="flex flex-wrap gap-1.5">
          {LIFECYCLE_PHASES.map((ph, i) => (
            <button
              key={ph.id}
              type="button"
              onClick={() => setPhaseIdx(i)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                phaseIdx === i ? "border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)]" : "border-[var(--border)] bg-[var(--elevated)] text-[var(--muted)]"
              }`}
            >
              {ph.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-[var(--muted)]">{LIFECYCLE_PHASES[phaseIdx].desc}</p>
        <div className="flex flex-wrap gap-3 pt-1 text-[11px]">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={noStartupProbe} onChange={(e) => setNoStartupProbe(e.target.checked)} className="accent-rose-400" />
            <span>ลบ startupProbe</span>
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={zeroSpareSurge} onChange={(e) => setZeroSpareSurge(e.target.checked)} className="accent-rose-400" />
            <span>ตั้ง maxSurge: 1 (Zero Spare GPU)</span>
          </label>
        </div>
        {(noStartupProbe || zeroSpareSurge) && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-400">
            {noStartupProbe && <div>• <b>CrashLoopBackOff:</b> Kubelet ฆ่า Pod ระหว่างโหลด Weights!</div>}
            {zeroSpareSurge && <div>• <b>Deployment Deadlock:</b> Pod ใหม่ติด Pending (Insufficient nvidia.com/gpu) ต้องใช้ maxSurge: 0, maxUnavailable: 1</div>}
          </div>
        )}
      </div>
    </div>
  );
}
