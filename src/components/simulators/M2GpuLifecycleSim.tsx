import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { MODEL_CATALOG, calculateVramSizing } from "@/engine/vram";
import { useHandbookStore } from "@/store/useHandbookStore";

const PRESETS = [
  { id: "llama-fp16", label: "Llama-3.1-8B FP16", modelKey: "meta-llama/Llama-3.1-8B-Instruct", weightPrecision: "fp16", kvPrecision: "fp16", gpuVramGb: 24, gpuMemoryUtilization: 1.0, enforceEager: false, defaultSeqLen: 8192, defaultConcurrency: 32 },
  { id: "qwen-bf16", label: "Qwen2.5-7B BF16", modelKey: "Qwen/Qwen2.5-7B-Instruct", weightPrecision: "bf16", kvPrecision: "fp16", gpuVramGb: 24, gpuMemoryUtilization: 0.85, enforceEager: false, defaultSeqLen: 8192, defaultConcurrency: 16 },
  { id: "qwen-awq", label: "Qwen2.5-7B AWQ", modelKey: "Qwen/Qwen2.5-7B-Instruct", weightPrecision: "int4_awq", kvPrecision: "fp16", gpuVramGb: 24, gpuMemoryUtilization: 0.92, enforceEager: false, defaultSeqLen: 4096, defaultConcurrency: 32 },
  { id: "rtx4050", label: "RTX 4050 (3B AWQ)", modelKey: "Qwen/Qwen2.5-3B-Instruct", weightPrecision: "int4_awq", kvPrecision: "fp8", gpuVramGb: 6, gpuMemoryUtilization: 0.85, enforceEager: true, defaultSeqLen: 2048, defaultConcurrency: 8 },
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
    gpuVramGb: preset.gpuVramGb,
    gpuMemoryUtilization: preset.gpuMemoryUtilization,
    numReplicas: replicas,
    enforceEager,
  });

  const usableGb = preset.gpuVramGb * preset.gpuMemoryUtilization;
  const pct = (v: number) => Math.min(100, (v / preset.gpuVramGb) * 100);

  return (
    <div className="space-y-4">
      <Card className="gap-3 py-4">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-0">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-[var(--tone-cyan)]">
            GQA VRAM Sizing &amp; Time-Slicing (--enforce-eager)
          </CardTitle>
          <Badge
            variant="outline"
            data-testid="vram-status-badge"
            className={
              res.fitsGpu
                ? "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-bold tabular-nums"
                : "border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)] font-bold tabular-nums"
            }
          >
            {res.fitsGpu
              ? `FITS GPU (Max C=${res.maxConcurrentSeqsOnGpu})`
              : `OOM (${res.totalVramGb} > ${usableGb.toFixed(1)} GB)`}
          </Badge>
        </CardHeader>

        <CardContent className="space-y-3 px-4 py-0">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <Button
                key={p.id}
                type="button"
                size="xs"
                variant={presetId === p.id ? "default" : "outline"}
                data-testid={`preset-${p.id}`}
                onClick={() => {
                  setPresetId(p.id);
                  setSeqLen(p.defaultSeqLen);
                  setConcurrency(p.defaultConcurrency);
                  setReplicas(1);
                  setEnforceEager(p.enforceEager);
                }}
                className="text-[11px]"
              >
                {p.label}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div className="col-span-2 space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Concurrency (C)</span>
                <span className="font-bold tabular-nums">{concurrency} seqs</span>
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
            </div>

            <div className="space-y-1">
              <label htmlFor="m2-seq-len" className="block text-muted-foreground">
                Seq Len (S)
              </label>
              <select
                id="m2-seq-len"
                value={seqLen}
                onChange={(e) => setSeqLen(Number(e.target.value))}
                className="w-full rounded-md border border-border bg-secondary px-2 py-1 text-foreground"
              >
                <option value={2048}>2,048</option>
                <option value={4096}>4,096</option>
                <option value={8192}>8,192</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="m2-replicas" className="block text-muted-foreground">
                Time-Slice Pods
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="m2-replicas"
                  type="number"
                  min={1}
                  max={4}
                  value={replicas}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setReplicas(Number.isFinite(v) ? Math.min(4, Math.max(1, Math.trunc(v))) : 1);
                  }}
                  className="w-12 rounded-md border border-border bg-secondary px-2 py-1 tabular-nums text-foreground"
                />
                <div className="flex items-center gap-1.5">
                  <Switch
                    id="m2-eager-switch"
                    size="sm"
                    checked={enforceEager}
                    onCheckedChange={setEnforceEager}
                  />
                  <label htmlFor="m2-eager-switch" className="cursor-pointer text-[11px]">
                    eager
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div
              role="img"
              aria-label={`VRAM breakdown: Weights ${res.weightsGb} GB, KV-Cache ${res.kvCacheGb} GB, Overhead ${res.overheadGb} GB`}
              className="flex h-4 w-full overflow-hidden rounded-full border border-border bg-secondary"
            >
              <div style={{ width: `${pct(res.weightsGb)}%` }} className="bg-sky-500" />
              <div style={{ width: `${pct(res.kvCacheGb)}%` }} className="bg-emerald-500" />
              <div style={{ width: `${pct(res.overheadGb)}%` }} className="bg-amber-500" />
            </div>
            <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground tabular-nums">
              <span>
                <b className="text-[var(--tone-cyan)]">Weights:</b> {res.weightsGb} GB
              </span>
              <span>
                <b className="text-[var(--tone-emerald)]">KV-Cache:</b> {res.kvCacheGb} GB
              </span>
              <span>
                <b className="text-[var(--tone-amber)]">Overhead:</b> {res.overheadGb} GB
              </span>
              <span className="ml-auto font-bold text-foreground">
                Total: {res.totalVramGb} / {preset.gpuVramGb} GB
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* K8s 3-Tier Probes & RollingUpdate */}
      <Card className="gap-2.5 py-4 text-xs">
        <CardHeader className="px-4 py-0">
          <CardTitle className="text-xs font-bold">
            Kubernetes 3-Tier Probes &amp; Zero-Spare-GPU Chaos
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5 px-4 py-0">
          <div className="flex flex-wrap gap-1.5">
            {LIFECYCLE_PHASES.map((ph, i) => (
              <Button
                key={ph.id}
                type="button"
                size="xs"
                variant={phaseIdx === i ? "default" : "outline"}
                onClick={() => setPhaseIdx(i)}
                className="text-[11px]"
              >
                {ph.label}
              </Button>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">{LIFECYCLE_PHASES[phaseIdx].desc}</p>
          <div className="flex flex-wrap gap-4 pt-1 text-[11px]">
            <div className="flex items-center gap-2">
              <Switch
                id="m2-no-startup"
                size="sm"
                checked={noStartupProbe}
                onCheckedChange={setNoStartupProbe}
              />
              <label htmlFor="m2-no-startup" className="cursor-pointer">
                ลบ startupProbe
              </label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="m2-zero-surge"
                size="sm"
                checked={zeroSpareSurge}
                onCheckedChange={setZeroSpareSurge}
              />
              <label htmlFor="m2-zero-surge" className="cursor-pointer">
                ตั้ง maxSurge: 1 (Zero Spare GPU)
              </label>
            </div>
          </div>
          {(noStartupProbe || zeroSpareSurge) && (
            <div className="rounded-lg border border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] p-2.5 text-[11px] font-medium text-[var(--tone-rose)]">
              {noStartupProbe && <div>• <b>CrashLoopBackOff:</b> Kubelet ฆ่า Pod ระหว่างโหลด Weights!</div>}
              {zeroSpareSurge && (
                <div>
                  • <b>Deployment Deadlock:</b> Pod ใหม่ติด Pending (Insufficient nvidia.com/gpu) ต้องใช้ maxSurge: 0, maxUnavailable: 1
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
