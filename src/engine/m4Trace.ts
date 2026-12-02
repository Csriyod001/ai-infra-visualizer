import {
  maskPostCallOutput,
  maskThaiPii,
  pickEppEndpoint,
  simulateFailover,
  validateThaiIdChecksum,
} from "./m4Gateway";
import type { SimulationSession, TraceScenarioMeta } from "./traceSchema";

export const M4_SCENARIOS: TraceScenarioMeta[] = [
  {
    id: "m4-happy-path",
    chapterId: "m4",
    label: "1. Happy Path (EPP → Primary)",
    description: "Virtual Key ผ่าน → Redis Miss → EPP เลือก Primary Pod → 200 OK SSE",
  },
  {
    id: "m4-pdpa-cache-hit",
    chapterId: "m4",
    label: "2. Pre-Call PDPA → Redis Cache Hit",
    description: "Mask บัตรประชาชน/เบอร์โทรก่อนสร้าง Cache Key → Redis Exact Cache Hit ข้าม GPU",
  },
  {
    id: "m4-strict-mod11",
    chapterId: "m4",
    label: "3. Strict Modulo-11 Checksum",
    description: "เลข 13 หลักที่ Checksum ผิดจะไม่ถูก Mask เมื่อเปิด Strict Mode (ลด False Positive)",
  },
  {
    id: "m4-batch-429",
    chapterId: "m4",
    label: "4. Batch Quota Exceeded (429)",
    description: "Virtual Key กลุ่ม Batch เกิน 10 RPM ใน Redis → LiteLLM ตัด 429 ทันที",
  },
  {
    id: "m4-epp-sheddable-429",
    chapterId: "m4",
    label: "5. EPP Scoring + Sheddable 429",
    description: "KV ≥ 85% ทั้ง Primary/Secondary → EPP ตัดทราฟฟิก Sheddable ด้วย HTTP 429",
  },
  {
    id: "m4-failover-503",
    chapterId: "m4",
    label: "6. Primary Spike/503 Failover (3.0s)",
    description: "Primary คืน 503/ค้าง > 3.0s (num_retries: 0) → สลับไป Secondary ทันที",
  },
  {
    id: "m4-zero-trust-drop",
    chapterId: "m4",
    label: "7. Zero-Trust NetworkPolicy DROP",
    description: "Client พยายามยิงตรงเข้า vllm-primary:8000 ข้าม Gateway → โดน K8s NetworkPolicy DROP",
  },
  {
    id: "m4-post-call-obfuscated",
    chapterId: "m4",
    label: "8. Obfuscated Thai PDPA + post_call Hook",
    description: "จับเลขบัตรติดคำไทย/เลขไทย/zero-width และซ้อน async_post_call_success_hook ก่อนส่งคืนผู้ใช้",
  },
];

const SAMPLE_VALID_PII = "ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678";
const SAMPLE_INVALID_ID = "ลูกค้า 1-1007-01234-56-9 โทร 081-234-5678";

export function buildM4TraceSession(scenarioId: string): SimulationSession {
  switch (scenarioId) {
    case "m4-pdpa-cache-hit": {
      const pdpa = maskThaiPii(SAMPLE_VALID_PII, false);
      return {
        sessionId: "m4-pdpa-cache-hit",
        chapterId: "m4",
        scenarioId,
        scenarioTitle: "Pre-Call PDPA Masking → Redis Exact Cache Hit",
        scenarioSubtitle: "Mask ข้อมูลส่วนบุคคลก่อนเข้า Redis และไม่เสียรอบ GPU เมื่อ Cache Hit",
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "security",
            packetId: "pkt-pdpa-01",
            label: "Pre-Call PDPA Masking",
            fromNode: "gw",
            toNode: "redis",
            status: "ok",
            pdu: {
              protocol: "LiteLLM Pre-Call Hook",
              method: "POST",
              path: "/v1/chat/completions",
              before: { prompt: SAMPLE_VALID_PII, redactions: 0 },
              after: { prompt: pdpa.masked, redactions: pdpa.redactions },
              changedKeys: ["prompt", "redactions"],
              summary: `Redacted ${pdpa.redactions} PII entities before Redis cache lookup`,
            },
            graphPatch: {
              nodeMetrics: {
                gw: { health: "healthy", latencyMs: 2, badgeText: "PII MASKED" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/mock_vllm_server/pdpa_guardrail.py",
              symbol: "mask_thai_pii",
            },
            narrationTh: `Pre-Call Hook ตรวจพบเลขบัตรประชาชน 13 หลักและเบอร์โทร → Mask เป็น <THAI_ID_REDACTED> และ <THAI_PHONE_REDACTED> (${pdpa.redactions} จุด) ก่อนสร้าง Cache Key`,
          },
          {
            step: 1,
            tMs: 6,
            plane: "data",
            packetId: "pkt-pdpa-01",
            label: "Redis Cache HIT",
            fromNode: "gw",
            toNode: "redis",
            status: "cached",
            pdu: {
              protocol: "RESP3 / Redis Exact Cache",
              method: "GET",
              path: "litellm:cache:sha256(sanitized)",
              before: { cacheKeyInput: pdpa.masked, ttlSec: 600 },
              after: { cacheStatus: "HIT", gpuBypassed: true, ttftMs: 6 },
              changedKeys: ["cacheStatus", "gpuBypassed", "ttftMs"],
              summary: "Exact cache hit on sanitized prompt — 0 GPU tokens consumed",
            },
            graphPatch: {
              nodeMetrics: {
                redis: { health: "healthy", latencyMs: 4, badgeText: "CACHE HIT" },
                p1: { kvPct: 32, queueDepth: 1, health: "healthy" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/litellm_config.yaml",
              symbol: "cache_params",
            },
            narrationTh:
              "Redis พบ Cache Hit จากข้อความที่ Mask แล้ว! ตอบกลับลูกค้าได้ทันทีใน ~6ms โดยไม่ต้องส่งงานเข้า EPP หรือ GPU และไม่เสี่ยงข้อมูล PII รั่วข้ามผู้เช่า",
          },
        ],
      };
    }

    case "m4-strict-mod11": {
      const idValid = validateThaiIdChecksum("1-1007-01234-56-1");
      const idInvalid = validateThaiIdChecksum("1-1007-01234-56-9");
      const strictResult = maskThaiPii(SAMPLE_INVALID_ID, true);
      const epp = pickEppEndpoint(
        [
          { id: "vllm-primary-svc", prefixHitRatio: 0.9, waitingQueue: 2, kvCacheUsage: 0.32 },
          { id: "vllm-secondary-svc", prefixHitRatio: 0.7, waitingQueue: 4, kvCacheUsage: 0.25 },
        ],
        "Critical",
      );
      return {
        sessionId: "m4-strict-mod11",
        chapterId: "m4",
        scenarioId,
        scenarioTitle: "Strict Modulo-11 Checksum Validation",
        scenarioSubtitle: "ลด False Positive ของเลข 13 หลักที่ไม่ใช่เลขบัตรประชาชนจริง",
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "security",
            packetId: "pkt-mod11-01",
            label: "Modulo-11 Check",
            fromNode: "gw",
            toNode: "epp",
            status: "ok",
            pdu: {
              protocol: "PDPA Modulo-11",
              before: { prompt: SAMPLE_INVALID_ID, strictChecksum: true, validSample: idValid },
              after: {
                prompt: strictResult.masked,
                candidateChecksumValid: idInvalid,
                redactions: strictResult.redactions,
              },
              changedKeys: ["prompt", "candidateChecksumValid", "redactions"],
              summary: "Invalid Modulo-11 13-digit ID preserved; Thai phone still redacted",
            },
            graphPatch: {
              nodeMetrics: {
                gw: { health: "healthy", latencyMs: 2, badgeText: "MOD-11 STRICT" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/mock_vllm_server/pdpa_guardrail.py",
              symbol: "validate_thai_id_checksum",
            },
            narrationTh: `เปิด Strict Modulo-11: เลข 1-1007-01234-56-9 ตรวจ checksum ได้ ${String(idInvalid)} จึงคงไว้ (ไม่ mask มั่ว) แต่เบอร์โทรยังถูก mask เหลือ ${strictResult.redactions} redaction`,
          },
          {
            step: 1,
            tMs: 8,
            plane: "control",
            packetId: "pkt-mod11-01",
            label: `EPP → ${epp.winnerId}`,
            fromNode: "gw",
            toNode: "epp",
            status: "ok",
            pdu: {
              protocol: "GAIE v1.0.0 EPP (InferenceObjective v1alpha2)",
              before: {
                criticality: "Critical",
                header: "x-gateway-inference-objective: qwen-tier-realtime",
                overlay: "ai-inference-gateway:8080/v1",
                scores: epp.scores,
              },
              after: { winnerId: epp.winnerId, shed429: epp.shed429, poolRef: "vllm-qwen-pool" },
              changedKeys: ["winnerId"],
            },
            graphPatch: {
              nodeMetrics: {
                epp: { health: "healthy", latencyMs: 3, badgeText: "ROUTED P1" },
                p1: { kvPct: 32, queueDepth: 2, health: "healthy" },
                p2: { kvPct: 25, queueDepth: 4, health: "healthy" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/k8s/inference-extension-v1.yaml",
              symbol: "InferencePool",
            },
            narrationTh: `ส่งต่อ GAIE EPP คำนวณคะแนน S(i): Primary ได้ ${epp.scores["vllm-primary-svc"]} ชนะ Secondary (${epp.scores["vllm-secondary-svc"]})`,
          },
          {
            step: 2,
            tMs: 145,
            plane: "data",
            packetId: "pkt-mod11-01",
            label: "200 OK SSE",
            fromNode: "epp",
            toNode: "p1",
            status: "ok",
            pdu: {
              protocol: "HTTP/1.1 SSE",
              before: { sanitizedPrompt: strictResult.masked },
              after: { status: 200, backend: epp.winnerId, ttftMs: 137 },
              changedKeys: ["status", "backend"],
            },
            graphPatch: {
              nodeMetrics: {
                p1: { kvPct: 34, queueDepth: 2, health: "healthy", latencyMs: 137 },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/mock_vllm_server/app.py",
            },
            narrationTh: "vllm-primary-svc ประมวลผลและสตรีม SSE กลับเรียบร้อยโดยไม่ทำลายเลขรหัสอ้างอิง 13 หลักของลูกค้า",
          },
        ],
      };
    }

    case "m4-batch-429":
      return {
        sessionId: "m4-batch-429",
        chapterId: "m4",
        scenarioId,
        scenarioTitle: "Multi-Tenant Virtual Key Quota — Batch HTTP 429",
        scenarioSubtitle: "กัน Noisy Neighbor ด้วย RPM/TPM Limit บน Redis",
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-batch-11",
            label: "Check RPM/TPM",
            fromNode: "gw",
            toNode: "redis",
            status: "shed_429",
            pdu: {
              protocol: "LiteLLM Virtual Key",
              method: "POST",
              path: "/v1/chat/completions",
              before: { virtualKey: "sk-batch-team", tier: "qwen2.5-7b-batch", rpmLimit: 10, tpmLimit: 25000 },
              after: { currentRpm: 11, status: 429, error: "RateLimitExceeded" },
              changedKeys: ["currentRpm", "status", "error"],
              summary: "Batch tenant exceeded 10 RPM limit in Redis counter",
            },
            graphPatch: {
              nodeMetrics: {
                gw: { health: "degraded", latencyMs: 3, badgeText: "429 QUOTA" },
                redis: { health: "healthy", latencyMs: 2, badgeText: "11/10 RPM" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/litellm_config.yaml",
              symbol: "qwen2.5-7b-batch",
            },
            narrationTh:
              "sk-batch-team ยิงคำขอที่ 11 ใน 1 นาทีเกินโควตา rpm: 10 (tpm: 25000) ที่เก็บใน Redis → LiteLLM ปฏิเสธทันทีด้วย HTTP 429 ไม่ปล่อยไปรบกวน GPU Pool",
          },
        ],
      };

    case "m4-epp-sheddable-429": {
      const backends = [
        { id: "vllm-primary-svc", prefixHitRatio: 0.8, waitingQueue: 10, kvCacheUsage: 0.91 },
        { id: "vllm-secondary-svc", prefixHitRatio: 0.7, waitingQueue: 18, kvCacheUsage: 0.89 },
      ];
      const epp = pickEppEndpoint(backends, "Sheddable", 0.85);
      return {
        sessionId: "m4-epp-sheddable-429",
        chapterId: "m4",
        scenarioId,
        scenarioTitle: "GAIE v1 EPP Scoring + Sheddable Load Shedding (429)",
        scenarioSubtitle: "ปกป้อง Critical Realtime เมื่อ KV-Cache ≥ 85%",
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-shed-01",
            label: "Sheddable Req",
            fromNode: "gw",
            toNode: "epp",
            status: "ok",
            pdu: {
              protocol: "Gateway → GAIE EPP",
              before: { criticality: "Sheddable", priority: -10 },
              after: { forwardedToEpp: true, kvThreshold: 0.85 },
              changedKeys: ["forwardedToEpp"],
            },
            graphPatch: {
              nodeMetrics: {
                gw: { health: "healthy", latencyMs: 2 },
                p1: { kvPct: 91, queueDepth: 10, health: "critical" },
                p2: { kvPct: 89, queueDepth: 18, health: "critical" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/k8s/inference-extension-v1.yaml",
              symbol: "EndpointPicker",
            },
            narrationTh: "คำขอระดับ Sheddable (งาน Batch) ถูกส่งเข้า GAIE EPP (:9002) เพื่อประเมินสุขภาพ Pod ปลายทาง",
          },
          {
            step: 1,
            tMs: 5,
            plane: "control",
            packetId: "pkt-shed-01",
            label: "EPP Shed 429",
            fromNode: "epp",
            toNode: "gw",
            status: "shed_429",
            pdu: {
              protocol: "EPP ExtProc",
              before: {
                primaryKv: "91%",
                secondaryKv: "89%",
                scores: epp.scores,
              },
              after: {
                eligibleCandidates: 0,
                shed429: epp.shed429,
                httpStatus: 429,
              },
              changedKeys: ["eligibleCandidates", "shed429", "httpStatus"],
              summary: `All backends >= 85% KV -> Sheddable rejected (${epp.shed429})`,
            },
            graphPatch: {
              nodeMetrics: {
                epp: { health: "degraded", latencyMs: 3, badgeText: "429 SHED" },
                gw: { health: "degraded", badgeText: "HTTP 429" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/k8s/inference-extension-v1.yaml",
              symbol: "InferenceObjective",
            },
            narrationTh: `EPP คำนวณ S(p1)=${epp.scores["vllm-primary-svc"]}, S(p2)=${epp.scores["vllm-secondary-svc"]} แต่ทั้งคู่มี KV ≥ 85% จึงตัด Sheddable ทันทีด้วย HTTP 429 เพื่อสงวน VRAM ให้ Critical traffic`,
          },
        ],
      };
    }

    case "m4-failover-503": {
      const fo = simulateFailover({
        primaryLatencyMs: 3500,
        primaryHttp503: true,
        streamTimeoutMs: 3000,
      });
      return {
        sessionId: "m4-failover-503",
        chapterId: "m4",
        scenarioId,
        scenarioTitle: "Primary Spike / HTTP 503 → Automated Failover",
        scenarioSubtitle: "stream_timeout: 3.0s, num_retries: 0 (ป้องกัน Retry Storm 64×)",
        modeNote:
          "SPEC Guardrail #10: Production GPU failover ใช้เวลา ~3.0–3.5s (Mock pod ใน Kind ~60ms)",
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-fo-01",
            label: "Route Primary",
            fromNode: "gw",
            toNode: "epp",
            status: "ok",
            pdu: {
              protocol: "LiteLLM → EPP",
              before: { num_retries: 0, stream_timeout: "3.0s" },
              after: { candidate: "vllm-primary-svc" },
              changedKeys: ["candidate"],
            },
            graphPatch: {
              nodeMetrics: {
                gw: { health: "healthy", latencyMs: 2, badgeText: "retries=0" },
                epp: { health: "healthy", latencyMs: 2 },
                p1: { kvPct: 58, queueDepth: 12, health: "degraded" },
                p2: { kvPct: 22, queueDepth: 2, health: "healthy" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/litellm_config.yaml",
              symbol: "router_settings",
            },
            narrationTh: "ส่งคำขอด้วย num_retries: 0 และ stream_timeout: 3.0s เข้าสู่ vllm-primary-svc",
          },
          {
            step: 1,
            tMs: 3000,
            plane: "data",
            packetId: "pkt-fo-01",
            label: "503 / Timeout 3.0s",
            fromNode: "epp",
            toNode: "p1",
            status: "error",
            pdu: {
              protocol: "HTTP/1.1 SSE",
              before: { target: "vllm-primary-svc", timeoutMs: 3000 },
              after: { httpStatus: 503, effectiveLatencyMs: fo.effectiveLatencyMs, fallbackTriggered: fo.fallbackTriggered },
              changedKeys: ["httpStatus", "effectiveLatencyMs", "fallbackTriggered"],
            },
            graphPatch: {
              nodeMetrics: {
                p1: { kvPct: 95, queueDepth: 28, health: "critical", latencyMs: 3500, badgeText: "503 ERR" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/litellm_config.yaml",
              symbol: "fallbacks",
            },
            narrationTh:
              "Primary ตอบ 503 / เกิน stream_timeout 3,000ms! LiteLLM ไม่ทำ nested retry (num_retries: 0) แต่สั่งเปิดวงจร fallback ทันที",
          },
          {
            step: 2,
            tMs: 3140,
            plane: "control",
            packetId: "pkt-fo-01",
            label: "Failover → Secondary",
            fromNode: "epp",
            toNode: "p2",
            status: "failover",
            pdu: {
              protocol: "LiteLLM Fallback",
              before: { routedBackend: "vllm-primary-svc" },
              after: { routedBackend: fo.routedBackend, httpStatus: 200, totalFailoverMs: fo.effectiveLatencyMs },
              changedKeys: ["routedBackend", "httpStatus"],
            },
            graphPatch: {
              nodeMetrics: {
                epp: { health: "healthy", badgeText: "FAILOVER" },
                p2: { kvPct: 24, queueDepth: 3, health: "healthy", latencyMs: 140, badgeText: "200 OK" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/litellm_config.yaml",
              symbol: "qwen2.5-7b-secondary",
            },
            narrationTh: `สลับทราฟฟิกไป ${fo.routedBackend} สำเร็จ (Prod ~3.0–3.5s / Mock ~60ms) โดยไม่เกิด Retry Storm`,
          },
        ],
      };
    }

    case "m4-zero-trust-drop":
      return {
        sessionId: "m4-zero-trust-drop",
        chapterId: "m4",
        scenarioId,
        scenarioTitle: "Zero-Trust NetworkPolicy — Direct Bypass DROP",
        scenarioSubtitle: "บล็อกทราฟฟิกที่พยายามยิงตรงเข้า vllm-primary:8000 โดยไม่ผ่าน Gateway",
        modeNote:
          "หมายเหตุ: Kind CNI เริ่มต้น (kindnetd) ไม่บังคับ NetworkPolicy ต้องใช้ Calico หรือ Cilium ในคลัสเตอร์จริง",
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "security",
            packetId: "pkt-zt-00",
            label: "Zero-Trust Ready",
            fromNode: "gw",
            toNode: "p1",
            status: "ok",
            pdu: {
              protocol: "K8s NetworkPolicy",
              before: { policy: "vllm-serving-only-via-gateway-and-monitoring" },
              after: { allowedSenders: ["litellm-gateway", "vllm-qwen-epp", "monitoring"], port: 8000 },
            },
            graphPatch: {
              nodeMetrics: {
                gw: { health: "healthy", badgeText: "ALLOWED" },
                p1: { kvPct: 30, queueDepth: 1, health: "healthy", badgeText: "PROTECTED" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/k8s/network-policies.yaml",
              symbol: "vllm-serving-only-via-gateway-and-monitoring",
            },
            narrationTh:
              "NetworkPolicy ใน namespace ai-platform อนุญาตให้เฉพาะ litellm-gateway, EPP และ monitoring เข้าพอร์ต 8000 ของ vLLM เท่านั้น",
          },
          {
            step: 1,
            tMs: 4,
            plane: "security",
            packetId: "pkt-zt-01",
            label: "Bypass DROP",
            fromNode: "rogue-client",
            toNode: "p1",
            status: "dropped",
            pdu: {
              protocol: "TCP :8000 (Direct Pod IP)",
              before: { srcPod: "rogue-client", dstPod: "vllm-primary:8000", bypassGateway: true },
              after: { action: "DROP", reason: "NetworkPolicy ingress denied", pdpaBypassPrevented: true },
              changedKeys: ["action", "reason", "pdpaBypassPrevented"],
              summary: "Direct pod-to-pod bypass blocked by Calico/Cilium NetworkPolicy",
            },
            graphPatch: {
              spawnNodes: [
                {
                  id: "rogue-client",
                  x: 190,
                  y: -75,
                  data: {
                    label: "rogue-client",
                    role: "Untrusted Pod (Bypass Attempt)",
                    guardrail: "Blocked by NetworkPolicy ingress rules",
                    tone: "rose",
                    metrics: { health: "critical", badgeText: "BLOCKED" },
                  },
                },
              ],
              spawnEdges: [
                { id: "m4-rogue-drop", source: "rogue-client", target: "p1", dashed: true, type: "packet" },
              ],
              nodeMetrics: {
                p1: { health: "healthy", badgeText: "NETPOL DROP" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/k8s/network-policies.yaml",
              symbol: "spec.ingress",
            },
            narrationTh:
              "rogue-client พยายามยิงตรงเข้า vllm-primary:8000 เพื่อหลบ PDPA Hook และ Rate Limit → โดน NetworkPolicy DROP ทันทีที่ระดับ Pod Ingress!",
          },
        ],
      };

    case "m4-post-call-obfuscated": {
      const obfPrompt = "เลขบัตร\u200b1100701234561ครับ โทร ๐๘๑-๒๓๔-๕๖๗๘";
      const preMasked = maskThaiPii(obfPrompt, false);
      const rawBackendOut = "ผลตรวจสอบลูกค้า 1100701234561 สถานะปกติ";
      const postMasked = maskPostCallOutput(rawBackendOut, false);
      return {
        sessionId: "m4-post-call-obfuscated",
        chapterId: "m4",
        scenarioId,
        scenarioTitle: "Obfuscated Thai PDPA + async_post_call_success_hook",
        scenarioSubtitle: "NFKC + Zero-Width Strip + เลขไทย ๐-๙ + (?<!\\d)...(?!\\d) ทั้ง Pre-call และ Post-call",
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "security",
            packetId: "pkt-m4-obf-01",
            label: "Pre-Call Obfuscated PDPA Mask",
            fromNode: "gw",
            toNode: "epp",
            status: "ok",
            pdu: {
              protocol: "PDPAPIIMasker.mask_text (NFKC + Thai Digits)",
              before: { rawPrompt: obfPrompt, zeroWidthPresent: true },
              after: { maskedPrompt: preMasked.masked, redactions: preMasked.redactions },
              changedKeys: ["maskedPrompt", "redactions"],
            },
            graphPatch: {
              nodeMetrics: {
                gw: { health: "healthy", latencyMs: 2, badgeText: `PDPA x${preMasked.redactions}` },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/mock_vllm_server/pdpa_guardrail.py",
              symbol: "mask_text",
            },
            narrationTh: `Pre-Call Hook ลบ zero-width (\\u200b), แปลงเลขไทย (๐-๙) และจับเลขบัตรติดคำไทย ("เลขบัตร1100701234561ครับ") ได้ครบ ${preMasked.redactions} จุด`,
          },
          {
            step: 1,
            tMs: 18,
            plane: "data",
            packetId: "pkt-m4-obf-02",
            label: "Backend Raw Output (PII Leak Risk)",
            fromNode: "p1",
            toNode: "epp",
            status: "failover",
            pdu: {
              protocol: "vLLM Backend Response",
              before: { inferenceComplete: true },
              after: { rawOutput: rawBackendOut },
              changedKeys: ["rawOutput"],
            },
            graphPatch: {
              nodeMetrics: {
                p1: { health: "degraded", badgeText: "RAW PII OUT" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/mock_vllm_server/app.py",
              symbol: "handle_chat_completion",
            },
            narrationTh: "โมเดลสร้างคำตอบที่มีเลข 13 หลักติดออกมาจาก Context → ส่งย้อนกลับผ่าน Gateway",
          },
          {
            step: 2,
            tMs: 22,
            plane: "security",
            packetId: "pkt-m4-obf-03",
            label: "Post-Call Hook Redacted",
            fromNode: "epp",
            toNode: "gw",
            status: "ok",
            pdu: {
              protocol: "async_post_call_success_hook",
              before: { rawOutput: rawBackendOut },
              after: { sanitizedOutput: postMasked.masked, redactions: postMasked.outputRedactions },
              changedKeys: ["sanitizedOutput", "redactions"],
            },
            graphPatch: {
              nodeMetrics: {
                gw: { health: "healthy", badgeText: "POST-CALL SAFE" },
                p1: { health: "healthy", badgeText: "200 OK" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/mock_vllm_server/pdpa_guardrail.py",
              symbol: "async_post_call_success_hook",
            },
            narrationTh: `async_post_call_success_hook ตรวจจับและปิดบังเลข 13 หลักในคำตอบเป็น <THAI_ID_REDACTED> (${postMasked.outputRedactions} จุด) ก่อนส่งคืน Client`,
          },
        ],
      };
    }

    case "m4-happy-path":
    default: {
      const epp = pickEppEndpoint(
        [
          { id: "vllm-primary-svc", prefixHitRatio: 0.92, waitingQueue: 2, kvCacheUsage: 0.35 },
          { id: "vllm-secondary-svc", prefixHitRatio: 0.65, waitingQueue: 5, kvCacheUsage: 0.45 },
        ],
        "Critical",
      );
      return {
        sessionId: "m4-happy-path",
        chapterId: "m4",
        scenarioId: "m4-happy-path",
        scenarioTitle: "Happy Path — Virtual Key → Redis Miss → EPP → Primary 200 OK",
        scenarioSubtitle: "เส้นทางปกติของคำขอ Critical ผ่าน LiteLLM Gateway (:4000) และ GAIE EPP (:9002)",
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-ok-01",
            label: "Cache Miss",
            fromNode: "gw",
            toNode: "redis",
            status: "ok",
            pdu: {
              protocol: "LiteLLM → Redis",
              method: "GET",
              before: { virtualKey: "sk-realtime-team", rpmQuota: "12/120" },
              after: { cacheStatus: "MISS", keyChecked: true },
              changedKeys: ["cacheStatus"],
            },
            graphPatch: {
              nodeMetrics: {
                gw: { health: "healthy", latencyMs: 2, badgeText: "AUTH OK" },
                redis: { health: "healthy", latencyMs: 2, badgeText: "MISS" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/litellm_config.yaml",
              symbol: "model_list",
            },
            narrationTh: "Virtual Key ผ่านการตรวจ RPM/TPM และ PDPA Masking แล้ว — ตรวจ Redis (:6379) พบ Cache Miss จึงส่งต่อให้ EPP",
          },
          {
            step: 1,
            tMs: 5,
            plane: "control",
            packetId: "pkt-ok-01",
            label: "EPP Score Pick",
            fromNode: "gw",
            toNode: "epp",
            status: "ok",
            pdu: {
              protocol: "GAIE v1.0.0 EPP (InferenceObjective v1alpha2)",
              before: {
                criticality: "Critical",
                header: "x-gateway-inference-objective: qwen-tier-realtime",
                overlay: "ai-inference-gateway:8080/v1",
                scores: epp.scores,
              },
              after: { winnerId: epp.winnerId, shed429: false, poolRef: "vllm-qwen-pool" },
              changedKeys: ["winnerId"],
            },
            graphPatch: {
              nodeMetrics: {
                epp: { health: "healthy", latencyMs: 3, badgeText: `S=${epp.scores["vllm-primary-svc"]}` },
                p1: { kvPct: 35, queueDepth: 2, health: "healthy" },
                p2: { kvPct: 45, queueDepth: 5, health: "healthy" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/k8s/inference-extension-v1.yaml",
              symbol: "InferencePool",
            },
            narrationTh: `EPP คำนวณ S(i): Primary=${epp.scores["vllm-primary-svc"]} > Secondary=${epp.scores["vllm-secondary-svc"]} → เลือก ${epp.winnerId}`,
          },
          {
            step: 2,
            tMs: 125,
            plane: "data",
            packetId: "pkt-ok-01",
            label: "200 OK SSE",
            fromNode: "epp",
            toNode: "p1",
            status: "ok",
            pdu: {
              protocol: "HTTP/1.1 SSE",
              before: { target: epp.winnerId, stream: true },
              after: { httpStatus: 200, ttftMs: 120, itlMs: 21.4 },
              changedKeys: ["httpStatus", "ttftMs"],
            },
            graphPatch: {
              nodeMetrics: {
                p1: { kvPct: 37, queueDepth: 2, health: "healthy", latencyMs: 120, badgeText: "200 SSE" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m4-gateway/mock_vllm_server/app.py",
            },
            narrationTh: "vllm-primary-svc ตอบกลับแบบ SSE Streaming สำเร็จ (TTFT 120ms, ITL 21.4ms)",
          },
        ],
      };
    }
  }
}
