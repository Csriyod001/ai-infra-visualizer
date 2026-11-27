/** TypeScript port of handbook/labs/m2-k8s-gpu/vram_calculator.py (parity-tested). */

export const PRECISION_BYTES: Record<string, number> = {
  fp32: 4.0,
  fp16: 2.0,
  bf16: 2.0,
  fp8: 1.0,
  int8: 1.0,
  int4_awq: 0.58,
  int4_raw: 0.5,
};

export interface ModelArchSpec {
  modelId: string;
  paramsBillion: number;
  numLayers: number;
  numQueryHeads: number;
  numKvHeads: number;
  headDim: number;
}

export const MODEL_CATALOG: Record<string, ModelArchSpec> = {
  "meta-llama/Llama-3.1-8B-Instruct": { modelId: "meta-llama/Llama-3.1-8B-Instruct", paramsBillion: 8.03, numLayers: 32, numQueryHeads: 32, numKvHeads: 8, headDim: 128 },
  "Qwen/Qwen2.5-7B-Instruct": { modelId: "Qwen/Qwen2.5-7B-Instruct", paramsBillion: 7.615, numLayers: 28, numQueryHeads: 28, numKvHeads: 4, headDim: 128 },
  "Qwen/Qwen2.5-3B-Instruct": { modelId: "Qwen/Qwen2.5-3B-Instruct", paramsBillion: 3.09, numLayers: 36, numQueryHeads: 16, numKvHeads: 2, headDim: 128 },
  "Qwen/Qwen2.5-0.5B-Instruct": { modelId: "Qwen/Qwen2.5-0.5B-Instruct", paramsBillion: 0.494, numLayers: 24, numQueryHeads: 14, numKvHeads: 2, headDim: 64 },
};

export interface VramOptions {
  weightPrecision?: string;
  kvPrecision?: string;
  seqLen?: number;
  concurrentSeqs?: number;
  gpuVramGb?: number;
  gpuMemoryUtilization?: number;
  numReplicas?: number;
  enforceEager?: boolean;
}

export interface VramBreakdown {
  weightsGb: number;
  kvCacheBytesPerToken: number;
  kvCacheGb: number;
  overheadGb: number;
  totalVramGb: number;
  totalVramGib: number;
  fitsGpu: boolean;
  maxConcurrentSeqsOnGpu: number;
  maxConcurrentPerReplica: number;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function computeKvCacheBytesPerToken(spec: ModelArchSpec, kvPrecision = "fp16"): number {
  const b = PRECISION_BYTES[kvPrecision];
  if (b === undefined) throw new Error(`Unsupported kv_precision: ${kvPrecision}`);
  return Math.trunc(2 * spec.numLayers * spec.numKvHeads * spec.headDim * b);
}

export function calculateVramSizing(spec: ModelArchSpec, o: VramOptions = {}): VramBreakdown {
  const {
    weightPrecision = "fp16",
    kvPrecision = "fp16",
    seqLen = 4096,
    concurrentSeqs = 16,
    gpuVramGb = 24.0,
    gpuMemoryUtilization = 0.92,
    numReplicas = 1,
    enforceEager = false,
  } = o;
  const bParam = PRECISION_BYTES[weightPrecision];
  if (bParam === undefined) throw new Error(`Unsupported weight_precision: ${weightPrecision}`);

  const safeSeqLen = Number.isFinite(seqLen) ? Math.max(0, seqLen) : 0;
  const safeConcurrent = Number.isFinite(concurrentSeqs) ? Math.max(0, concurrentSeqs) : 0;
  const safeGpuVram = Number.isFinite(gpuVramGb) ? Math.max(0, gpuVramGb) : 0;
  const safeUtil = Number.isFinite(gpuMemoryUtilization) ? Math.min(1, Math.max(0, gpuMemoryUtilization)) : 0;
  const safeReplicas = Number.isFinite(numReplicas) ? Math.max(1, Math.trunc(numReplicas)) : 1;

  const weightsGb = (spec.paramsBillion * 1e9 * bParam * safeReplicas) / 1e9;
  const kvPerToken = computeKvCacheBytesPerToken(spec, kvPrecision);
  const kvCacheGb = (kvPerToken * safeSeqLen * safeConcurrent * safeReplicas) / 1e9;

  let perReplicaOverhead = enforceEager ? 0.7 : 2.2;
  if (safeReplicas === 1 && !enforceEager) perReplicaOverhead = 2.5;
  const overheadGb = perReplicaOverhead * safeReplicas;

  const totalVramGb = weightsGb + kvCacheGb + overheadGb;
  const totalVramGib = (totalVramGb * 1e9) / 1024 ** 3;
  const usable = safeGpuVram * safeUtil;
  const availForKv = Math.max(0, usable - weightsGb - overheadGb);
  const bytesPerSeq = kvPerToken * safeSeqLen;
  const maxConcurrent = bytesPerSeq > 0 ? Math.floor((availForKv * 1e9) / bytesPerSeq) : 0;

  return {
    weightsGb: round2(weightsGb),
    kvCacheBytesPerToken: kvPerToken,
    kvCacheGb: round2(kvCacheGb),
    overheadGb: round2(overheadGb),
    totalVramGb: round2(totalVramGb),
    totalVramGib: round2(totalVramGib),
    fitsGpu: totalVramGb <= usable,
    maxConcurrentSeqsOnGpu: maxConcurrent,
    maxConcurrentPerReplica: Math.floor(maxConcurrent / safeReplicas),
  };
}
