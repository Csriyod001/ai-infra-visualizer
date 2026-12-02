import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetricCell, MetricStrip } from "@/components/ui/metric-strip";
import { NumericStepper } from "@/components/ui/numeric-stepper";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { StatusBanner } from "@/components/ui/status-banner";
import { Switch } from "@/components/ui/switch";
import { L4_ECC_USABLE_GIB, MODEL_CATALOG, RTX4050_RAW_GIB, calculateVramSizing } from "@/engine/vram";
import { useHandbookStore } from "@/store/useHandbookStore";

const PRESETS = [
  { id: "llama-fp16", label: "Llama-3.1-8B FP16", modelKey: "meta-llama/Llama-3.1-8B-Instruct", weightPrecision: "fp16", kvPrecision: "fp16", gpuVramGib: L4_ECC_USABLE_GIB, gpuMemoryUtilization: 1.0, enforceEager: false, defaultSeqLen: 8192, defaultConcurrency: 32, defaultReplicas: 1 },
  { id: "qwen-bf16", label: "Qwen2.5-7B BF16", modelKey: "Qwen/Qwen2.5-7B-Instruct", weightPrecision: "bf16", kvPrecision: "fp16", gpuVramGib: L4_ECC_USABLE_GIB, gpuMemoryUtilization: 0.85, enforceEager: false, defaultSeqLen: 8192, defaultConcurrency: 16, defaultReplicas: 1 },
  { id: "qwen-awq", label: "Qwen2.5-7B AWQ", modelKey: "Qwen/Qwen2.5-7B-Instruct", weightPrecision: "int4_awq", kvPrecision: "fp16", gpuVramGib: L4_ECC_USABLE_GIB, gpuMemoryUtilization: 0.92, enforceEager: false, defaultSeqLen: 4096, defaultConcurrency: 32, defaultReplicas: 1 },
  { id: "qwen-fp8", label: "Qwen2.5-7B FP8 W+KV", modelKey: "Qwen/Qwen2.5-7B-Instruct", weightPrecision: "fp8", kvPrecision: "fp8", gpuVramGib: L4_ECC_USABLE_GIB, gpuMemoryUtilization: 0.92, enforceEager: false, defaultSeqLen: 4096, defaultConcurrency: 32, defaultReplicas: 1 },
  { id: "rtx4050", label: "RTX 4050 (3B AWQ)", modelKey: "Qwen/Qwen2.5-3B-Instruct", weightPrecision: "int4_awq", kvPrecision: "fp8", gpuVramGib: RTX4050_RAW_GIB, gpuMemoryUtilization: 0.85, enforceEager: true, defaultSeqLen: 2048, defaultConcurrency: 8, defaultReplicas: 1 },
  { id: "time-slice-4x", label: "4× 0.5B Eager (u=0.80)", modelKey: "Qwen/Qwen2.5-0.5B-Instruct", weightPrecision: "bf16", kvPrecision: "fp16", gpuVramGib: L4_ECC_USABLE_GIB, gpuMemoryUtilization: 0.8, enforceEager: true, defaultSeqLen: 2048, defaultConcurrency: 8, defaultReplicas: 4 },
] as const;

const LIFECYCLE_PHASES = [
  { id: "boot", label: "1. Boot & Model Load", desc: "startupProbe ระงับ livenessProbe จนกว่าโหลดโมเดลเข้า VRAM เสร็จ" },
  { id: "ready", label: "2. Ready (/readyz 200)", desc: "readinessProbe ผ่าน — Kubelet เพิ่ม Pod เข้า EndpointSlice รับทราฟฟิก" },
  { id: "drain", label: "3. SIGTERM + preStop 5s", desc: "หยุดรับคำขอใหม่และรอ 5s ให้สตรีมเก่าจบครบ ลด 502 จาก 4.8% → 0.0%" },
] as const;

export function M2GpuLifecycleSim() {
  const simPreset = useHandbookStore((s) => s.simPreset);
  const [presetId, setPresetId] = useState<string>("qwen-awq");
  const [seqLen, setSeqLen] = useState(4096);
  const [concurrency, setConcurrency] = useState(32);
  const [replicas, setReplicas] = useState(1);
  const [enforceEager, setEnforceEager] = useState(false);

  const [phaseIdx, setPhaseIdx] = useState(0);
  const [noStartupProbe, setNoStartupProbe] = useState(false);
  const [zeroSpareSurge, setZeroSpareSurge] = useState(false);

  useEffect(() => {
    if (!simPreset || simPreset.chapterId !== "m2") return;
    if (simPreset.presetId === "llama-fp16") {
      setPresetId("llama-fp16");
      setSeqLen(8192);
      setConcurrency(32);
      setReplicas(1);
      setEnforceEager(false);
    } else if (simPreset.presetId === "qwen-awq") {
      setPresetId("qwen-awq");
      setSeqLen(4096);
      setConcurrency(32);
      setReplicas(1);
      setEnforceEager(false);
    } else if (simPreset.presetId === "rtx4050") {
      setPresetId("rtx4050");
      setSeqLen(2048);
      setConcurrency(8);
      setReplicas(1);
      setEnforceEager(true);
    } else if (simPreset.presetId === "zero-spare") {
      setZeroSpareSurge(true);
      setPhaseIdx(2);
    }
  }, [simPreset]);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[2];
  const res = calculateVramSizing(MODEL_CATALOG[preset.modelKey], {
    weightPrecision: preset.weightPrecision,
    kvPrecision: preset.kvPrecision,
    seqLen,
    concurrentSeqs: concurrency,
    gpuVramGib: preset.gpuVramGib,
    gpuMemoryUtilization: preset.gpuMemoryUtilization,
    numReplicas: replicas,
    enforceEager,
  });

  const usableGib = preset.gpuVramGib * preset.gpuMemoryUtilization;
  const pct = (v: number) => Math.min(100, (v / preset.gpuVramGib) * 100);

  return (
    <div className="space-y-4">
      {/* 1. GQA VRAM Sizing & Time-Slicing */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--tone-cyan)]">
              GQA VRAM Sizing &amp; Time-Slicing (--enforce-eager)
            </h3>
            <p className="mt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
              {preset.gpuVramGib === L4_ECC_USABLE_GIB
                ? "Pure Binary GiB · NVIDIA L4 22.50 GiB ECC-usable (24.00 GiB raw)"
                : "Pure Binary GiB · RTX 4050 6.00 GiB"}
            </p>
          </div>
          <Badge
            tone={res.fitsGpu ? "emerald" : "rose"}
            data-testid="vram-status-badge"
            className="font-mono font-bold tabular-nums"
          >
            {res.fitsGpu
              ? replicas > 1
                ? `FITS GPU (Max C=${res.maxConcurrentPerReplica}/rep, ${res.maxConcurrentSeqsOnGpu} total)`
                : `FITS GPU (Max C=${res.maxConcurrentSeqsOnGpu})`
              : `OOM (${res.totalVramGib} > ${usableGib.toFixed(2)} GiB)`}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <Button
              key={p.id}
              type="button"
              size="sm"
              variant={presetId === p.id ? "default" : "outline"}
              data-testid={`preset-${p.id}`}
              onClick={() => {
                setPresetId(p.id);
                setSeqLen(p.defaultSeqLen);
                setConcurrency(p.defaultConcurrency);
                setReplicas(p.defaultReplicas);
                setEnforceEager(p.enforceEager);
              }}
              className="h-9 text-xs sm:h-8"
            >
              {p.label}
            </Button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Concurrency (C)</span>
              <span className="font-mono font-bold tabular-nums text-foreground">{concurrency} seqs</span>
            </div>
            <Slider
              data-testid="vram-concurrency-slider"
              aria-label="Concurrency sequences"
              min={1}
              max={64}
              step={1}
              value={[concurrency]}
              onValueChange={([v]) => setConcurrency(v)}
            />
            <div className="flex justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
              <span>1 seq</span>
              <span>64 seqs</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="m2-seq-len" className="block text-[11px] font-medium text-muted-foreground">
              Seq Len (S)
            </label>
            <Select
              id="m2-seq-len"
              value={seqLen}
              onChange={(e) => setSeqLen(Number(e.target.value))}
              className="font-mono tabular-nums"
            >
              <option value={2048}>2,048</option>
              <option value={4096}>4,096</option>
              <option value={8192}>8,192</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="m2-replicas" className="block text-[11px] font-medium text-muted-foreground">
              Time-Slice Pods
            </label>
            <NumericStepper
              id="m2-replicas"
              min={1}
              max={4}
              value={replicas}
              onChange={setReplicas}
              ariaLabel="Time-Slice Pods"
            />
          </div>

          <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2 sm:col-span-2">
            <label htmlFor="m2-eager-switch" className="cursor-pointer font-medium text-foreground">
              --enforce-eager (Disable CUDA Graphs)
            </label>
            <Switch
              id="m2-eager-switch"
              checked={enforceEager}
              onCheckedChange={setEnforceEager}
            />
          </div>
        </div>

        {/* Stacked VRAM Bar + MetricStrip */}
        <div className="space-y-2.5">
          <div
            role="img"
            aria-label={`VRAM breakdown: Weights ${res.weightsGib} GiB, KV-Cache ${res.kvCacheGib} GiB, Overhead ${res.overheadGib} GiB`}
            className="flex h-3.5 w-full overflow-hidden rounded-full border border-border bg-secondary"
          >
            <div style={{ width: `${pct(res.weightsGib)}%` }} className="bg-[var(--tone-cyan)]" />
            <div style={{ width: `${pct(res.kvCacheGib)}%` }} className="bg-[var(--tone-emerald)]" />
            <div style={{ width: `${pct(res.overheadGib)}%` }} className="bg-[var(--tone-amber)]" />
          </div>

          <MetricStrip className="grid-cols-2 sm:grid-cols-4">
            <MetricCell label="Weights" value={`${res.weightsGib} GiB`} tone="cyan" />
            <MetricCell label="KV-Cache" value={`${res.kvCacheGib} GiB`} tone="emerald" />
            <MetricCell label="Overhead" value={`${res.overheadGib} GiB`} tone="amber" />
            <MetricCell
              label="Total VRAM"
              value={`${res.totalVramGib} / ${preset.gpuVramGib} GiB`}
              tone={res.fitsGpu ? "neutral" : "rose"}
            />
          </MetricStrip>
        </div>
      </div>

      {/* 2. K8s 3-Tier Probes & Zero-Spare-GPU Chaos */}
      <div className="space-y-3 border-t border-border pt-4 text-xs">
        <h4 className="text-xs font-bold text-foreground">
          Kubernetes 3-Tier Probes &amp; Zero-Spare-GPU Chaos
        </h4>

        <div className="flex flex-wrap gap-1.5">
          {LIFECYCLE_PHASES.map((ph, i) => (
            <Button
              key={ph.id}
              type="button"
              size="sm"
              variant={phaseIdx === i ? "default" : "outline"}
              onClick={() => setPhaseIdx(i)}
              className="h-9 text-xs sm:h-8"
            >
              {ph.label}
            </Button>
          ))}
        </div>

        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {LIFECYCLE_PHASES[phaseIdx].desc}
        </p>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
            <label htmlFor="m2-no-startup" className="cursor-pointer font-medium text-foreground">
              ลบ startupProbe
            </label>
            <Switch
              id="m2-no-startup"
              checked={noStartupProbe}
              onCheckedChange={setNoStartupProbe}
            />
          </div>
          <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
            <label htmlFor="m2-zero-surge" className="cursor-pointer font-medium text-foreground">
              ตั้ง maxSurge: 1 (Zero Spare GPU)
            </label>
            <Switch
              id="m2-zero-surge"
              checked={zeroSpareSurge}
              onCheckedChange={setZeroSpareSurge}
            />
          </div>
        </div>

        {(noStartupProbe || zeroSpareSurge) && (
          <StatusBanner
            tone="rose"
            icon={<AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
            className="text-[11px] font-medium"
          >
            <div className="space-y-1">
              {noStartupProbe && (
                <div>
                  • <b>CrashLoopBackOff:</b> Kubelet ฆ่า Pod ระหว่างโหลด Weights!
                </div>
              )}
              {zeroSpareSurge && (
                <div>
                  • <b>Deployment Deadlock:</b> Pod ใหม่ติด Pending (Insufficient nvidia.com/gpu) ต้องใช้{" "}
                  <code className="font-mono">maxSurge: 0, maxUnavailable: 1</code>
                </div>
              )}
            </div>
          </StatusBanner>
        )}
      </div>
    </div>
  );
}
