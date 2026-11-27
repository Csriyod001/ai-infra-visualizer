import { describe, expect, it } from "vitest";
import { MODEL_CATALOG as M, calculateVramSizing } from "./vram";

// Expected values generated from handbook/labs/m2-k8s-gpu/vram_calculator.py
const L = M["meta-llama/Llama-3.1-8B-Instruct"];
const Q7 = M["Qwen/Qwen2.5-7B-Instruct"];
const Q3 = M["Qwen/Qwen2.5-3B-Instruct"];
const Q05 = M["Qwen/Qwen2.5-0.5B-Instruct"];

const cases = [
  { n: "Llama-3.1-8B fp16 S=8192 C=32", s: L, o: { weightPrecision: "fp16", seqLen: 8192, concurrentSeqs: 32, gpuMemoryUtilization: 1.0 }, e: [16.06, 131072, 34.36, 2.5, 52.92, false, 5, 5] },
  { n: "Qwen7B bf16 S=8192 C=16", s: Q7, o: { weightPrecision: "bf16", seqLen: 8192, concurrentSeqs: 16, gpuMemoryUtilization: 0.85 }, e: [15.23, 57344, 7.52, 2.5, 25.25, false, 5, 5] },
  { n: "Qwen7B AWQ S=4096 C=32", s: Q7, o: { weightPrecision: "int4_awq", seqLen: 4096, concurrentSeqs: 32, gpuMemoryUtilization: 0.92 }, e: [4.42, 57344, 7.52, 2.5, 14.43, true, 64, 64] },
  { n: "Qwen7B FP8 W+KV", s: Q7, o: { weightPrecision: "fp8", kvPrecision: "fp8", seqLen: 4096, concurrentSeqs: 32, gpuMemoryUtilization: 0.92 }, e: [7.62, 28672, 3.76, 2.5, 13.87, true, 101, 101] },
  { n: "Qwen3B AWQ RTX4050 6GB", s: Q3, o: { weightPrecision: "int4_awq", kvPrecision: "fp8", seqLen: 2048, concurrentSeqs: 8, gpuVramGb: 6, gpuMemoryUtilization: 0.85, enforceEager: true }, e: [1.79, 18432, 0.3, 0.7, 2.79, true, 69, 69] },
  { n: "4x time-sliced Qwen0.5B eager", s: Q05, o: { weightPrecision: "bf16", seqLen: 2048, concurrentSeqs: 8, gpuMemoryUtilization: 0.85, numReplicas: 4, enforceEager: true }, e: [3.95, 12288, 0.81, 2.8, 7.56, true, 542, 135] },
] as const;

describe("vram.ts parity with vram_calculator.py", () => {
  for (const c of cases) {
    it(c.n, () => {
      const r = calculateVramSizing(c.s, c.o);
      expect([r.weightsGb, r.kvCacheBytesPerToken, r.kvCacheGb, r.overheadGb, r.totalVramGb, r.fitsGpu, r.maxConcurrentSeqsOnGpu, r.maxConcurrentPerReplica]).toEqual([...c.e]);
    });
  }
});
