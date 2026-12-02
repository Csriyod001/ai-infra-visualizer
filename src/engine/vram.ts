/** TypeScript port of handbook/labs/m2-k8s-gpu/vram_calculator.py (Pure Binary GiB, parity-tested). */

export const GIB = 1024 ** 3;
export const L4_RAW_GIB = 24.0;
export const L4_ECC_USABLE_GIB = 22.5;
export const RTX4050_RAW_GIB = 6.0;

export const PRECISION_BYTES: Record<string, number> = {
  fp32: 4.0,
  fp16: 2.0,
  bf16: 2.0,
  fp8: 1.0,
  int8: 1.0,
  // INT4-AWQ quantized transformer blocks: 0.50 B weight + ~0.025 B group-128 FP16 scale/zero metadata
  int4_awq: 0.525,
  int4_raw: 0.5,
};

export interface ModelArchSpec {
  modelId: string;
  paramsBillion: number;
  numLayers: number;
  numQueryHeads: number;
  numKvHeads: number;
  headDim: number;
  /** Parameters kept in FP16 during INT4-AWQ / FP8 quantization (embed_tokens + untied lm_head). */
  unquantizedFp16ParamsBillion: number;
}

export const MODEL_CATALOG: Record<string, ModelArchSpec> = {
  "meta-llama/Llama-3.1-8B-Instruct": {
    modelId: "meta-llama/Llama-3.1-8B-Instruct",
    paramsBillion: 8.03,
    numLayers: 32,
    numQueryHeads: 32,
    numKvHeads: 8,
    headDim: 128,
    unquantizedFp16ParamsBillion: 1.051,
  },
  "Qwen/Qwen2.5-7B-Instruct": {
    modelId: "Qwen/Qwen2.5-7B-Instruct",
    paramsBillion: 7.62,
    numLayers: 28,
    numQueryHeads: 28,
    numKvHeads: 4,
    headDim: 128,
    unquantizedFp16ParamsBillion: 1.09,
  },
  "Qwen/Qwen2.5-3B-Instruct": {
    modelId: "Qwen/Qwen2.5-3B-Instruct",
    paramsBillion: 3.09,
    numLayers: 36,
    numQueryHeads: 16,
    numKvHeads: 2,
    headDim: 128,
    unquantizedFp16ParamsBillion: 0.311,
  },
  "Qwen/Qwen2.5-0.5B-Instruct": {
    modelId: "Qwen/Qwen2.5-0.5B-Instruct",
    paramsBillion: 0.494,
    numLayers: 24,
    numQueryHeads: 14,
    numKvHeads: 2,
    headDim: 64,
    unquantizedFp16ParamsBillion: 0.136,
  },
};

export interface VramOptions {
  weightPrecision?: string;
  kvPrecision?: string;
  seqLen?: number;
  concurrentSeqs?: number;
  gpuVramGib?: number;
  gpuMemoryUtilization?: number;
  numReplicas?: number;
  enforceEager?: boolean;
  runtimeOverheadGib?: number;
}

export interface VramBreakdown {
  weightsGib: number;
  kvCacheBytesPerToken: number;
  kvCacheGib: number;
  overheadGib: number;
  totalVramGib: number;
  totalVramGb: number;
  availableKvPoolGib: number;
  maxKvTokensOnGpu: number;
  fitsGpu: boolean;
  maxConcurrentSeqsOnGpu: number;
  maxConcurrentPerReplica: number;
}

const round2 = (x: number) => Math.round(x * 100) / 100;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

export function computeKvCacheBytesPerToken(spec: ModelArchSpec, kvPrecision = "fp16"): number {
  const b = PRECISION_BYTES[kvPrecision];
  if (b === undefined) throw new Error(`Unsupported kv_precision: ${kvPrecision}`);
  return Math.trunc(2 * spec.numLayers * spec.numKvHeads * spec.headDim * b);
}

export function computeWeightsBytes(spec: ModelArchSpec, weightPrecision = "fp16"): number {
  const bParam = PRECISION_BYTES[weightPrecision];
  if (bParam === undefined) throw new Error(`Unsupported weight_precision: ${weightPrecision}`);
  if (
    (weightPrecision === "int4_awq" || weightPrecision === "fp8" || weightPrecision === "int8") &&
    spec.unquantizedFp16ParamsBillion > 0
  ) {
    const fp16Params = Math.min(spec.paramsBillion, spec.unquantizedFp16ParamsBillion);
    const quantParams = Math.max(0, spec.paramsBillion - fp16Params);
    return fp16Params * 1e9 * 2.0 + quantParams * 1e9 * bParam;
  }
  return spec.paramsBillion * 1e9 * bParam;
}

export function calculateVramSizing(spec: ModelArchSpec, o: VramOptions = {}): VramBreakdown {
  const {
    weightPrecision = "fp16",
    kvPrecision = "fp16",
    seqLen = 4096,
    concurrentSeqs = 16,
    gpuVramGib = L4_ECC_USABLE_GIB,
    gpuMemoryUtilization = 0.92,
    numReplicas = 1,
    enforceEager = false,
    runtimeOverheadGib,
  } = o;
  const bParam = PRECISION_BYTES[weightPrecision];
  if (bParam === undefined) throw new Error(`Unsupported weight_precision: ${weightPrecision}`);

  const safeSeqLen = Number.isFinite(seqLen) ? Math.max(0, seqLen) : 0;
  const safeConcurrent = Number.isFinite(concurrentSeqs) ? Math.max(0, concurrentSeqs) : 0;
  const safeGpuVramGib = Number.isFinite(gpuVramGib) ? Math.max(0, gpuVramGib) : 0;
  const safeUtil = Number.isFinite(gpuMemoryUtilization) ? Math.min(1, Math.max(0, gpuMemoryUtilization)) : 0;
  const safeReplicas = Number.isFinite(numReplicas) ? Math.max(1, Math.trunc(numReplicas)) : 1;

  const weightsPerReplicaGib = computeWeightsBytes(spec, weightPrecision) / GIB;
  const weightsGib = weightsPerReplicaGib * safeReplicas;

  const kvPerToken = computeKvCacheBytesPerToken(spec, kvPrecision);
  const kvCacheGib = (kvPerToken * safeSeqLen * safeConcurrent * safeReplicas) / GIB;

  let perReplicaOverheadGib: number;
  if (runtimeOverheadGib !== undefined && Number.isFinite(runtimeOverheadGib)) {
    perReplicaOverheadGib = Math.max(0, runtimeOverheadGib);
  } else if (enforceEager) {
    perReplicaOverheadGib = 0.7;
  } else if (safeReplicas === 1) {
    perReplicaOverheadGib = 2.5;
  } else {
    perReplicaOverheadGib = 2.2;
  }
  const overheadGib = perReplicaOverheadGib * safeReplicas;

  const totalVramGib = weightsGib + kvCacheGib + overheadGib;
  const totalVramGb = (totalVramGib * GIB) / 1e9;
  const usableVramGib = safeGpuVramGib * safeUtil;
  const fitsGpu = totalVramGib <= usableVramGib;

  const usablePerReplicaGib = usableVramGib / safeReplicas;
  const availableKvPerReplicaGib = Math.max(
    0,
    usablePerReplicaGib - weightsPerReplicaGib - perReplicaOverheadGib,
  );
  const availableKvPoolGib = availableKvPerReplicaGib * safeReplicas;
  const bytesPerSeq = kvPerToken * safeSeqLen;
  const maxConcurrentPerRep = bytesPerSeq > 0 ? Math.floor((availableKvPerReplicaGib * GIB) / bytesPerSeq) : 0;
  const maxConcurrent = maxConcurrentPerRep * safeReplicas;
  const maxKvTokens = kvPerToken > 0 ? Math.floor((availableKvPoolGib * GIB) / kvPerToken) : 0;

  return {
    weightsGib: round2(weightsGib),
    kvCacheBytesPerToken: kvPerToken,
    kvCacheGib: round2(kvCacheGib),
    overheadGib: round2(overheadGib),
    totalVramGib: round2(totalVramGib),
    totalVramGb: round2(totalVramGb),
    availableKvPoolGib: round3(availableKvPoolGib),
    maxKvTokensOnGpu: maxKvTokens,
    fitsGpu,
    maxConcurrentSeqsOnGpu: maxConcurrent,
    maxConcurrentPerReplica: maxConcurrentPerRep,
  };
}
