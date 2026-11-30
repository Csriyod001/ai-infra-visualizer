import { computeKvPool, computeUnitEconomics, simulatePagedAttention } from "./m3Vllm";
import type {
  PrefixHashBlock,
  SimulationSession,
  TraceSandboxConfig,
  TraceScenarioMeta,
} from "./traceSchema";

const GUARDRAIL_10_M3 =
  "SPEC Guardrail #10 & #12: ตัวเลข $/1M & KV Pool คำนวณจาก L4 24GB Benchmark — Quantization (AWQ/FP8) ต้องผ่าน Thai/JSON eval gate ก่อนขึ้น Prod";

// Pure synchronous FIPS 180-4 SHA-256 for deterministic Prefix Block Hash visualization
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 2 ** 32) >>> 0, false);

  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((v) => v.toString(16).padStart(8, "0"))
    .join("");
}

const BASE_PREFIX_BLOCKS = [
  "System: คุณคือผู้ช่วย AI ของ SiamShield ห้ามเปิดเผยข้อมูลส่วนบุคคล",
  "Policy: ตอบเป็นภาษาไทยที่กระชับ ตรวจสอบ PDPA และคืน JSON ตามสคีมา",
  "Context: คู่มือปฏิบัติการ SRE vLLM V1 PagedAttention 16-token blocks",
];

export function computePrefixHashChain(injectTimestamp: boolean): {
  blocks: PrefixHashBlock[];
  hitRatePct: number;
} {
  const baselineHashes: string[] = [];
  let prevBase = "GENESIS";
  for (const b of BASE_PREFIX_BLOCKS) {
    const h = sha256HexSync(`${prevBase}|${b}`).slice(0, 12);
    baselineHashes.push(h);
    prevBase = h;
  }

  const currentTexts = injectTimestamp
    ? [`[2026-11-30T12:00:01Z] ${BASE_PREFIX_BLOCKS[0]}`, BASE_PREFIX_BLOCKS[1], BASE_PREFIX_BLOCKS[2]]
    : BASE_PREFIX_BLOCKS;

  const blocks: PrefixHashBlock[] = [];
  let prevCurr = "GENESIS";
  let hits = 0;

  for (let i = 0; i < currentTexts.length; i++) {
    const currH = sha256HexSync(`${prevCurr}|${currentTexts[i]}`).slice(0, 12);
    const hit = currH === baselineHashes[i];
    if (hit) hits += 1;
    blocks.push({
      index: i,
      label: `Block ${i} (16 tok)`,
      textPreview: currentTexts[i].slice(0, 44) + (currentTexts[i].length > 44 ? "…" : ""),
      baselineHash: baselineHashes[i],
      currentHash: currH,
      hit,
    });
    prevCurr = currH;
  }

  return {
    blocks,
    hitRatePct: Math.round((hits / blocks.length) * 100),
  };
}

export const M3_SCENARIOS: TraceScenarioMeta[] = [
  {
    id: "m3-prefix-hash-chain",
    chapterId: "m3",
    label: "1. Chained SHA-256 Prefix Hash (Timestamp 0% Trap)",
    description: "แทรก Timestamp หน้า System Prompt → Block 0 hash เปลี่ยนและทำ Block 1-2 Miss ทั้งสาย (0% Hit)",
  },
  {
    id: "m3-config-a-recompute",
    chapterId: "m3",
    label: "2. Config A: BF16 (--no-enable-prefix-caching → RECOMPUTE)",
    description: "KV Pool 3.36 GB + ปิด APC → Preemption แบบ RECOMPUTE (vLLM V1 ยกเลิก SWAP แล้ว), Break-even 93.7%",
  },
  {
    id: "m3-config-b-apc",
    chapterId: "m3",
    label: "3. Config B: BF16 + APC Enabled",
    description: "เปิด Automatic Prefix Caching ลดการเก็บ Prefix ซ้ำ แต่ KV Pool BF16 ยังจำกัดที่ 3.36 GB",
  },
  {
    id: "m3-config-c-awq",
    chapterId: "m3",
    label: "4. Config C: AWQ + util 0.92 + Chunked Prefill 2048",
    description: "ขยาย KV Pool เป็น 16.00 GB (4.76×), Break-even 27.1%, ต้นทุน $0.33/1M @ 50% util",
  },
  {
    id: "m3-config-d-fp8",
    chapterId: "m3",
    label: "5. Config D: FP8 Weights + FP8 KV-Cache",
    description: "FP8 28,672 B/tok KV-Cache → 12.80 GB KV Pool (~478k tokens) สำหรับโมเดลที่รองรับ FP8",
  },
];

export function buildM3TraceSession(
  scenarioId: string,
  sandbox?: TraceSandboxConfig,
): SimulationSession {
  const activeSeqs = sandbox?.activeSeqs ?? 20;

  switch (scenarioId) {
    case "m3-config-a-recompute": {
      const enableApc = sandbox?.enableApc ?? false;
      const kv = computeKvPool({
        vramGb: 24,
        gpuUtil: 0.85,
        weightsGb: 15.24,
        overheadGb: 1.8,
        kvBytesPerToken: 57344,
      });
      const pa = simulatePagedAttention({
        totalBlocks: 16,
        activeSeqs,
        sharedPrefixBlocks: 8,
        uniqueBlocksPerSeq: 2,
        enableApc,
      });
      const econ = computeUnitEconomics({
        gpuHourlyUsd: 0.85,
        peakTps: 420,
        utilizationPct: 50,
        apiPricePer1M: 0.6,
      });

      return {
        sessionId: "m3-config-a-recompute",
        chapterId: "m3",
        scenarioId,
        scenarioTitle: "Config A: BF16 (--no-enable-prefix-caching) → RECOMPUTE",
        scenarioSubtitle: "KV Pool 3.36 GB ไม่พอรับ Burst → vLLM V1 ทำ RECOMPUTE (ไม่มี SWAP)",
        modeNote: GUARDRAIL_10_M3,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-m3-a-01",
            label: `APIServer → EngineCore (${activeSeqs} seqs)`,
            fromNode: "api",
            toNode: "core",
            status: "ok",
            pdu: {
              protocol: "vLLM V1 Multiprocessing",
              before: { precision: "BF16", weightsGb: 15.24, gpuUtil: 0.85 },
              after: { kvPoolGb: kv.kvPoolGb, kvTokens: kv.kvTokens, enableApc },
              changedKeys: ["kvPoolGb", "enableApc"],
            },
            graphPatch: {
              nodeMetrics: {
                api: { health: "healthy", badgeText: `${activeSeqs} SEQS` },
                core: { health: "degraded", badgeText: `KV POOL ${kv.kvPoolGb} GB` },
              },
            },
            codeRef: {
              file: "../handbook/chapters/03-vllm-serving-optimization.md",
              symbol: "config-a",
            },
            narrationTh: `Config A (BF16, util 0.85) เหลือ KV Pool เพียง ${kv.kvPoolGb} GB (~${Math.round(kv.kvTokens / 1000)}k tokens) และปิด APC (${String(enableApc)})`,
          },
          {
            step: 1,
            tMs: 25,
            plane: "control",
            packetId: "pkt-m3-a-02",
            label: `RECOMPUTE Preemption (${pa.preemptions}×)`,
            fromNode: "core",
            toNode: "paged",
            status: pa.preemptions > 0 ? "error" : "ok",
            pdu: {
              protocol: "vLLM V1 Scheduler (RECOMPUTE Only — No SWAP)",
              before: { totalBlocks: 16, totalBlocksNeeded: pa.totalBlocksNeeded },
              after: {
                kvUsagePct: pa.kvUsagePct,
                preemptions: pa.preemptions,
                preemptionMode: "RECOMPUTE (SWAP removed in V1)",
              },
              changedKeys: ["preemptions", "preemptionMode"],
            },
            graphPatch: {
              nodeMetrics: {
                paged: {
                  kvPct: pa.kvUsagePct,
                  health: pa.preemptions > 0 ? "critical" : "healthy",
                  badgeText: pa.preemptions > 0 ? `RECOMPUTE ${pa.preemptions}x` : "OK",
                },
              },
            },
            codeRef: {
              file: "../handbook/SPEC_AND_STYLE_GUIDE.md",
              symbol: "guardrail-2",
            },
            narrationTh: `ต้องการ ${pa.totalBlocksNeeded} blocks แต่มีเพียง 16 blocks → vLLM V1 สั่ง RECOMPUTE Preemption ${pa.preemptions} ครั้ง (ย้ำ: V1 ยกเลิก CPU SWAP แล้ว ใช้ RECOMPUTE เท่านั้น)`,
          },
          {
            step: 2,
            tMs: 55,
            plane: "telemetry",
            packetId: "pkt-m3-a-03",
            label: `FinOps Break-even ${econ.breakEvenPct}%`,
            fromNode: "core",
            toNode: "awq",
            status: "failover",
            pdu: {
              protocol: "Unit Economics",
              before: { peakTps: 420, gpuHourlyUsd: 0.85 },
              after: {
                breakEvenPct: econ.breakEvenPct,
                costPer1M: econ.costPer1M,
                apiPricePer1M: 0.6,
              },
              changedKeys: ["breakEvenPct", "costPer1M"],
            },
            graphPatch: {
              nodeMetrics: {
                awq: { health: "critical", badgeText: `BE ${econ.breakEvenPct}%` },
              },
            },
            codeRef: {
              file: "../handbook/labs/m3-vllm/README.md",
              symbol: "computeUnitEconomics",
            },
            narrationTh: `ต้นทุน BF16 อยู่ที่ $${econ.costPer1M}/1M tokens (ที่ 50% util) และต้องใช้ GPU ถึง ${econ.breakEvenPct}% จึงจะคุ้มทุนเทียบ API $0.60/1M`,
          },
        ],
      };
    }

    case "m3-config-b-apc": {
      const kv = computeKvPool({
        vramGb: 24,
        gpuUtil: 0.85,
        weightsGb: 15.24,
        overheadGb: 1.8,
        kvBytesPerToken: 57344,
      });
      const pa = simulatePagedAttention({
        totalBlocks: 16,
        activeSeqs: 4,
        sharedPrefixBlocks: 8,
        uniqueBlocksPerSeq: 2,
        enableApc: true,
      });
      return {
        sessionId: "m3-config-b-apc",
        chapterId: "m3",
        scenarioId,
        scenarioTitle: "Config B: BF16 + Automatic Prefix Caching (APC)",
        scenarioSubtitle: "เปิด APC ลด Shared Prefix Duplication แต่ยังติดเพดาน KV Pool 3.36 GB",
        modeNote: GUARDRAIL_10_M3,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-m3-b-01",
            label: "APC Enabled (Shared Prefix)",
            fromNode: "api",
            toNode: "core",
            status: "cached",
            pdu: {
              protocol: "vLLM V1 APC",
              before: { enableApc: false, duplicatedPrefixBlocks: 32 },
              after: { enableApc: true, sharedBlocksUsed: pa.sharedBlocksUsed, kvPoolGb: kv.kvPoolGb },
              changedKeys: ["enableApc", "sharedBlocksUsed"],
            },
            graphPatch: {
              nodeMetrics: {
                core: { health: "healthy", badgeText: "APC ON" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/03-vllm-serving-optimization.md",
              symbol: "config-b",
            },
            narrationTh: `Config B เปิด APC แชร์ System Prompt 8 blocks ร่วมกัน (${pa.sharedBlocksUsed} blocks แทนที่จะคูณตามจำนวน Request)`,
          },
          {
            step: 1,
            tMs: 25,
            plane: "data",
            packetId: "pkt-m3-b-02",
            label: `KV Pool Still ${kv.kvPoolGb} GB`,
            fromNode: "core",
            toNode: "paged",
            status: "ok",
            pdu: {
              protocol: "PagedAttention",
              before: { usedBlocks: pa.usedBlocks, totalBlocks: 16 },
              after: { kvUsagePct: pa.kvUsagePct, preemptions: pa.preemptions },
              changedKeys: ["kvUsagePct"],
            },
            graphPatch: {
              nodeMetrics: {
                paged: { kvPct: pa.kvUsagePct, health: "healthy", badgeText: `KV ${pa.kvUsagePct}%` },
              },
            },
            codeRef: {
              file: "../handbook/chapters/03-vllm-serving-optimization.md",
              symbol: "paged-attention",
            },
            narrationTh: `แม้ APC ช่วยลด TTFT และ Shared Blocks ได้ แต่เพราะน้ำหนัก BF16 กิน VRAM ไป 15.24 GB จึงยังมี KV Pool เพียง ${kv.kvPoolGb} GB (ต้องใช้ AWQ + util 0.92 ใน Config C เพื่อปลดล็อก 4.76×)`,
          },
        ],
      };
    }

    case "m3-config-c-awq": {
      const kv = computeKvPool({
        vramGb: 24,
        gpuUtil: 0.92,
        weightsGb: 4.42,
        overheadGb: 1.66,
        kvBytesPerToken: 57344,
      });
      const pa = simulatePagedAttention({
        totalBlocks: 64,
        activeSeqs: 16,
        sharedPrefixBlocks: 8,
        uniqueBlocksPerSeq: 2,
        enableApc: true,
      });
      const econ = computeUnitEconomics({
        gpuHourlyUsd: 0.85,
        peakTps: 1450,
        utilizationPct: 50,
        apiPricePer1M: 0.6,
      });
      return {
        sessionId: "m3-config-c-awq",
        chapterId: "m3",
        scenarioId,
        scenarioTitle: "Config C: AWQ + util 0.92 + Chunked Prefill 2048",
        scenarioSubtitle: "KV Pool ขยายเป็น 16.00 GB (4.76×) · Break-even 27.1% · $0.33/1M @ 50%",
        modeNote: GUARDRAIL_10_M3,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-m3-c-01",
            label: "Chunked Prefill 2048 + APC",
            fromNode: "api",
            toNode: "core",
            status: "ok",
            pdu: {
              protocol: "vLLM V1 Unified Chunked Prefill",
              before: { maxNumBatchedTokens: 2048, enableChunkedPrefill: true },
              after: { itlProtected: true, kvPoolGb: kv.kvPoolGb, kvTokens: kv.kvTokens },
              changedKeys: ["kvPoolGb", "kvTokens"],
            },
            graphPatch: {
              nodeMetrics: {
                core: { health: "healthy", badgeText: "CHUNK 2048 + APC" },
              },
            },
            codeRef: {
              file: "../handbook/SPEC_AND_STYLE_GUIDE.md",
              symbol: "guardrail-1",
            },
            narrationTh: `Unified Chunked Prefill (2048) หั่น Prefill ยาวไม่ให้บล็อก Decode ITL และ AWQ + util 0.92 ขยาย KV Pool เป็น ${kv.kvPoolGb.toFixed(2)} GB (~${Math.round(kv.kvTokens / 1000)}k tokens = 4.76× ของ Config A)`,
          },
          {
            step: 1,
            tMs: 20,
            plane: "data",
            packetId: "pkt-m3-c-02",
            label: `PagedAttention (${pa.kvUsagePct}% · 0 Preempt)`,
            fromNode: "core",
            toNode: "paged",
            status: "cached",
            pdu: {
              protocol: "PagedAttention 64-Block Pool",
              before: { totalBlocks: 64, activeSeqs: 16 },
              after: { usedBlocks: pa.usedBlocks, kvUsagePct: pa.kvUsagePct, preemptions: pa.preemptions },
              changedKeys: ["usedBlocks", "preemptions"],
            },
            graphPatch: {
              nodeMetrics: {
                paged: { kvPct: pa.kvUsagePct, health: "healthy", badgeText: "0 PREEMPT" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/03-vllm-serving-optimization.md",
              symbol: "paged-attention",
            },
            narrationTh: `ใช้งาน ${pa.usedBlocks}/64 blocks (${pa.kvUsagePct}%), 0% External Fragmentation และ 0 RECOMPUTE Preemptions`,
          },
          {
            step: 2,
            tMs: 45,
            plane: "telemetry",
            packetId: "pkt-m3-c-03",
            label: `$${econ.costPer1M}/1M (BE ${econ.breakEvenPct}%)`,
            fromNode: "core",
            toNode: "awq",
            status: "ok",
            pdu: {
              protocol: "FinOps & Thai/JSON Eval Gate",
              before: { apiPricePer1M: 0.6, peakTps: 1450 },
              after: {
                costPer1M: econ.costPer1M,
                breakEvenPct: econ.breakEvenPct,
                savingsPct: econ.savingsPct,
                evalGate: "Thai/JSON Eval PASS (Guardrail #12)",
              },
              changedKeys: ["costPer1M", "breakEvenPct"],
            },
            graphPatch: {
              nodeMetrics: {
                awq: { health: "healthy", badgeText: `$${econ.costPer1M}/1M · BE ${econ.breakEvenPct}%` },
              },
            },
            codeRef: {
              file: "../handbook/labs/m6-capstone-siamshield/src/siamshield_simulator.py",
              symbol: "unit_economics",
            },
            narrationTh: `Unit Economics: ต้นทุน $${econ.costPer1M}/1M tokens (ประหยัด ${econ.savingsPct}% ที่ 50% util, Break-even ${econ.breakEvenPct}%) และต้องผ่าน Thai/JSON Eval Gate (Guardrail #12)`,
          },
        ],
      };
    }

    case "m3-config-d-fp8": {
      const kv = computeKvPool({
        vramGb: 24,
        gpuUtil: 0.92,
        weightsGb: 7.62,
        overheadGb: 1.66,
        kvBytesPerToken: 28672,
      });
      return {
        sessionId: "m3-config-d-fp8",
        chapterId: "m3",
        scenarioId,
        scenarioTitle: "Config D: FP8 Weights + FP8 KV-Cache (28,672 B/tok)",
        scenarioSubtitle: "ลดขนาด KV-Cache ต่อ Token ลงครึ่งหนึ่ง (12.80 GB KV Pool ≈ 478k tokens)",
        modeNote: GUARDRAIL_10_M3,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-m3-d-01",
            label: "FP8 Weights + FP8 KV",
            fromNode: "api",
            toNode: "core",
            status: "ok",
            pdu: {
              protocol: "vLLM V1 FP8",
              before: { fp16KvBytesPerTok: 57344, weightsGb: 7.62 },
              after: { fp8KvBytesPerTok: 28672, kvPoolGb: kv.kvPoolGb, kvTokens: kv.kvTokens },
              changedKeys: ["fp8KvBytesPerTok", "kvPoolGb", "kvTokens"],
            },
            graphPatch: {
              nodeMetrics: {
                core: { health: "healthy", badgeText: "FP8 KV 28KB/tok" },
                awq: { health: "healthy", badgeText: `${kv.kvPoolGb.toFixed(2)} GB POOL` },
              },
            },
            codeRef: {
              file: "../handbook/chapters/03-vllm-serving-optimization.md",
              symbol: "config-d-fp8",
            },
            narrationTh: `FP8 ลดขนาด KV-Cache จาก 57,344 เหลือ 28,672 B/tok ได้ KV Pool ${kv.kvPoolGb.toFixed(2)} GB รองรับ ~${Math.round(kv.kvTokens / 1000)}k tokens พร้อมตรวจ Thai/JSON Eval Gate`,
          },
        ],
      };
    }

    case "m3-prefix-hash-chain":
    default: {
      const injectTimestamp = sandbox?.injectTimestamp ?? true;
      const cleanChain = computePrefixHashChain(false);
      const activeChain = computePrefixHashChain(injectTimestamp);

      return {
        sessionId: "m3-prefix-hash-chain",
        chapterId: "m3",
        scenarioId: "m3-prefix-hash-chain",
        scenarioTitle: "Chained SHA-256 Prefix Block Hash Visualizer",
        scenarioSubtitle: "แทรก Timestamp หน้า System Prompt → Hash เปลี่ยนทั้งสาย Hit Rate ร่วง 100% → 0%",
        modeNote: GUARDRAIL_10_M3,
        prefixHashChain: activeChain.blocks,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-m3-hash-01",
            label: "Baseline Static Prefix (100% Hit)",
            fromNode: "api",
            toNode: "core",
            status: "cached",
            pdu: {
              protocol: "vLLM V1 APC SHA-256 Chain",
              before: { promptPrefix: "Static System Prompt (Block 0..2)" },
              after: {
                H0: cleanChain.blocks[0].baselineHash,
                H1: cleanChain.blocks[1].baselineHash,
                H2: cleanChain.blocks[2].baselineHash,
                hitRatePct: 100,
              },
              changedKeys: ["hitRatePct"],
            },
            graphPatch: {
              nodeMetrics: {
                api: { health: "healthy", badgeText: "STATIC PROMPT" },
                core: { health: "healthy", badgeText: "APC HIT 100%" },
                paged: { kvPct: 28, health: "healthy", badgeText: "3/3 BLOCKS HIT" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/03-vllm-serving-optimization.md",
              symbol: "prefix-block-hashing",
            },
            narrationTh: `Static System Prompt: H0=${cleanChain.blocks[0].baselineHash} → H1=${cleanChain.blocks[1].baselineHash} → H2=${cleanChain.blocks[2].baselineHash} ตรงกับ KV Cache ทั้ง 3 Block (Hit Rate 100%)`,
          },
          {
            step: 1,
            tMs: 15,
            plane: "security",
            packetId: "pkt-m3-hash-02",
            label: injectTimestamp ? "Timestamp Injected @ Block 0" : "No Timestamp (Clean)",
            fromNode: "core",
            toNode: "paged",
            status: injectTimestamp ? "error" : "cached",
            pdu: {
              protocol: "SHA-256 Block 0 Hashing",
              before: { H0_baseline: cleanChain.blocks[0].baselineHash },
              after: {
                injectTimestamp,
                H0_current: activeChain.blocks[0].currentHash,
                block0Match: activeChain.blocks[0].hit,
              },
              changedKeys: ["H0_current", "block0Match"],
            },
            graphPatch: {
              nodeMetrics: {
                core: {
                  health: injectTimestamp ? "critical" : "healthy",
                  badgeText: injectTimestamp ? "BLOCK 0 MISS" : "BLOCK 0 HIT",
                },
              },
            },
            codeRef: {
              file: "../handbook/labs/m5-observability-sre/trigger_incident.py",
              symbol: "timestamp_bug",
            },
            narrationTh: injectTimestamp
              ? `แอปแทรก [2026-11-30T12:00:01Z] หน้า Block 0 → H0 กลายเป็น ${activeChain.blocks[0].currentHash} (ไม่ตรง ${cleanChain.blocks[0].baselineHash})!`
              : "ไม่ได้แทรก Timestamp หน้า System Prompt — Block 0 Hash ยังตรง 100%",
          },
          {
            step: 2,
            tMs: 30,
            plane: "data",
            packetId: "pkt-m3-hash-03",
            label: `Chain Avalanche (${activeChain.hitRatePct}% Hit)`,
            fromNode: "paged",
            toNode: "awq",
            status: activeChain.hitRatePct === 0 ? "error" : "cached",
            pdu: {
              protocol: "Chained Hash H_i = SHA256(H_{i-1} || Block_i)",
              before: {
                H1_base: cleanChain.blocks[1].baselineHash,
                H2_base: cleanChain.blocks[2].baselineHash,
              },
              after: {
                H1_curr: activeChain.blocks[1].currentHash,
                H2_curr: activeChain.blocks[2].currentHash,
                prefixHitRatePct: activeChain.hitRatePct,
              },
              changedKeys: ["H1_curr", "H2_curr", "prefixHitRatePct"],
            },
            graphPatch: {
              nodeMetrics: {
                paged: {
                  kvPct: activeChain.hitRatePct === 0 ? 88 : 28,
                  health: activeChain.hitRatePct === 0 ? "critical" : "healthy",
                  badgeText: `HIT RATE ${activeChain.hitRatePct}%`,
                },
              },
            },
            codeRef: {
              file: "../handbook/chapters/03-vllm-serving-optimization.md",
              symbol: "chained-prefix-hash",
            },
            narrationTh:
              activeChain.hitRatePct === 0
                ? `Avalanche Effect: เพราะ H1 พึ่งพา H0 และ H2 พึ่งพา H1 ทำให้ Block 1 (${activeChain.blocks[1].currentHash}) และ Block 2 (${activeChain.blocks[2].currentHash}) Miss ทั้งสาย → Prefix Hit Rate ตกเป็น 0%!`
                : "ทุก Block ในสายตรงกันทั้งหมด Prefix Hit Rate 100%",
          },
          {
            step: 3,
            tMs: 45,
            plane: "control",
            packetId: "pkt-m3-hash-04",
            label: "Fix: Move Timestamp to User Tail",
            fromNode: "api",
            toNode: "core",
            status: "ok",
            pdu: {
              protocol: "Prompt Engineering Guardrail",
              before: { badLayout: "[Timestamp] + [System Prompt] + [User]" },
              after: {
                goodLayout: "[System Prompt] + [User + Timestamp]",
                restoredHitRatePct: 100,
              },
              changedKeys: ["goodLayout", "restoredHitRatePct"],
            },
            graphPatch: {
              nodeMetrics: {
                core: { health: "healthy", badgeText: "RESTORED 100%" },
                paged: { kvPct: 28, health: "healthy", badgeText: "APC 100% HIT" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/05-observability-autoscaling-sre.md",
              symbol: "INC-2026-1111",
            },
            narrationTh: "วิธีแก้: ย้ายข้อมูล Dynamic (Timestamp/User ID) ไปไว้ท้าย User Prompt เท่านั้น เพื่อให้ Block 0..2 คงที่และคืน Prefix Hit Rate เป็น 100%",
          },
        ],
      };
    }
  }
}
