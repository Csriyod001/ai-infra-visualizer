import { describe, expect, it } from "vitest";
import { L4_ECC_USABLE_GIB, MODEL_CATALOG as M, RTX4050_RAW_GIB, calculateVramSizing } from "./vram";

// Expected values generated 1:1 from handbook/labs/m2-k8s-gpu/vram_calculator.py (Wave 10 Pure Binary GiB)
const L = M["meta-llama/Llama-3.1-8B-Instruct"];
const Q7 = M["Qwen/Qwen2.5-7B-Instruct"];
const Q3 = M["Qwen/Qwen2.5-3B-Instruct"];
const Q05 = M["Qwen/Qwen2.5-0.5B-Instruct"];

const cases = [
  {
    n: "Llama-3.1-8B fp16 S=8192 C=32 (u=1.0)",
    s: L,
    o: { weightPrecision: "fp16", seqLen: 8192, concurrentSeqs: 32, gpuVramGib: L4_ECC_USABLE_GIB, gpuMemoryUtilization: 1.0 },
    e: [14.96, 131072, 32.0, 2.5, 49.46, false, 5, 5],
  },
  {
    n: "Qwen7B bf16 S=8192 C=16 (u=0.85)",
    s: Q7,
    o: { weightPrecision: "bf16", seqLen: 8192, concurrentSeqs: 16, gpuVramGib: L4_ECC_USABLE_GIB, gpuMemoryUtilization: 0.85 },
    e: [14.19, 57344, 7.0, 2.5, 23.69, false, 5, 5],
  },
  {
    n: "Qwen7B AWQ S=4096 C=32 (u=0.92)",
    s: Q7,
    o: { weightPrecision: "int4_awq", seqLen: 4096, concurrentSeqs: 32, gpuVramGib: L4_ECC_USABLE_GIB, gpuMemoryUtilization: 0.92 },
    e: [5.22, 57344, 7.0, 2.5, 14.72, true, 59, 59],
  },
  {
    n: "Qwen7B FP8 W+KV S=4096 C=32 (u=0.92)",
    s: Q7,
    o: { weightPrecision: "fp8", kvPrecision: "fp8", seqLen: 4096, concurrentSeqs: 32, gpuVramGib: L4_ECC_USABLE_GIB, gpuMemoryUtilization: 0.92 },
    e: [8.11, 28672, 3.5, 2.5, 14.11, true, 92, 92],
  },
  {
    n: "Qwen3B AWQ RTX4050 6GiB FP8KV",
    s: Q3,
    o: { weightPrecision: "int4_awq", kvPrecision: "fp8", seqLen: 2048, concurrentSeqs: 8, gpuVramGib: RTX4050_RAW_GIB, gpuMemoryUtilization: 0.85, enforceEager: true },
    e: [1.94, 18432, 0.28, 0.7, 2.92, true, 70, 70],
  },
  {
    n: "4x time-sliced Qwen0.5B eager (u=0.80)",
    s: Q05,
    o: { weightPrecision: "bf16", seqLen: 2048, concurrentSeqs: 8, gpuVramGib: L4_ECC_USABLE_GIB, gpuMemoryUtilization: 0.8, numReplicas: 4, enforceEager: true },
    e: [3.68, 12288, 0.75, 2.8, 7.23, true, 488, 122],
  },
] as const;

describe("vram.ts parity with vram_calculator.py (Wave 10 Pure Binary GiB)", () => {
  for (const c of cases) {
    it(c.n, () => {
      const r = calculateVramSizing(c.s, c.o);
      expect([
        r.weightsGib,
        r.kvCacheBytesPerToken,
        r.kvCacheGib,
        r.overheadGib,
        r.totalVramGib,
        r.fitsGpu,
        r.maxConcurrentSeqsOnGpu,
        r.maxConcurrentPerReplica,
      ]).toEqual([...c.e]);
    });
  }

  it("matches vLLM V1 profile_run 4.41x KV pool expansion (3.135 GiB BF16 -> 13.82 GiB AWQ) and 4x CUDA Graph savings", () => {
    const profileBf16 = calculateVramSizing(Q7, {
      weightPrecision: "bf16",
      kvPrecision: "fp16",
      seqLen: 4096,
      concurrentSeqs: 32,
      gpuVramGib: L4_ECC_USABLE_GIB,
      gpuMemoryUtilization: 0.85,
      runtimeOverheadGib: 1.8,
    });
    const profileAwq = calculateVramSizing(Q7, {
      weightPrecision: "int4_awq",
      kvPrecision: "fp16",
      seqLen: 4096,
      concurrentSeqs: 32,
      gpuVramGib: L4_ECC_USABLE_GIB,
      gpuMemoryUtilization: 0.92,
      runtimeOverheadGib: 1.66,
    });
    expect(Math.abs(profileBf16.availableKvPoolGib - 3.135)).toBeLessThan(0.01);
    expect(Math.abs(profileAwq.availableKvPoolGib - 13.82)).toBeLessThan(0.01);
    expect(profileBf16.maxKvTokensOnGpu).toBeGreaterThanOrEqual(58600);
    expect(profileBf16.maxKvTokensOnGpu).toBeLessThanOrEqual(58800);
    expect(profileAwq.maxKvTokensOnGpu).toBeGreaterThanOrEqual(258500);
    expect(profileAwq.maxKvTokensOnGpu).toBeLessThanOrEqual(259000);
    const expansion = profileAwq.availableKvPoolGib / profileBf16.availableKvPoolGib;
    expect(expansion).toBeGreaterThanOrEqual(4.38);
    expect(expansion).toBeLessThanOrEqual(4.44);

    const cudaGraph4x = calculateVramSizing(Q05, {
      weightPrecision: "bf16",
      seqLen: 2048,
      concurrentSeqs: 8,
      gpuVramGib: L4_ECC_USABLE_GIB,
      gpuMemoryUtilization: 0.8,
      numReplicas: 4,
      enforceEager: false,
    });
    expect(cudaGraph4x.overheadGib).toBe(8.8);
  });
});
