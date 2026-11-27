import type { Edge, Node } from "@xyflow/react";

export type NodeTone = "cyan" | "emerald" | "amber" | "rose";

export interface TopoNodeMeta extends Record<string, unknown> {
  label: string;
  port?: string;
  role: string;
  guardrail: string;
  tone: NodeTone;
}

export interface ModuleTopology {
  nodes: Node<TopoNodeMeta>[];
  edges: Edge[];
}

const toneBorders: Record<NodeTone, string> = {
  cyan: "#38bdf8",
  emerald: "#10b981",
  amber: "#f59e0b",
  rose: "#f43f5e",
};

function makeNode(id: string, x: number, y: number, meta: TopoNodeMeta): Node<TopoNodeMeta> {
  return {
    id,
    position: { x, y },
    data: meta,
    style: {
      background: "var(--card)",
      color: "var(--fg)",
      border: `1.5px solid ${toneBorders[meta.tone]}`,
      borderRadius: 10,
      padding: "8px 12px",
      fontSize: 12,
      fontWeight: 600,
      minWidth: 138,
      textAlign: "center",
    },
  };
}

export const MODULE_TOPOLOGIES: Record<string, ModuleTopology> = {
  m0: {
    nodes: [
      makeNode("host", 0, 50, { label: "Host 16GB / 32GB", role: "Local Workstation (WSL2/Linux)", guardrail: "16GB safe: never run >1 vllm-cpu pod", tone: "cyan" }),
      makeNode("cache", 180, 50, { label: "HF_HOME Cache", role: "/tmp/ai-infra-hf-cache -> /cache/huggingface", guardrail: "Mounted RW to avoid re-downloading weights", tone: "emerald" }),
      makeNode("kind", 370, 10, { label: "Kind Cluster", role: "ai-platform-local + Mock vLLM (<80MB)", guardrail: "85% Local Path ($0 budget)", tone: "emerald" }),
      makeNode("l4", 370, 95, { label: "Cloud L4 24GB", role: "Qwen2.5-7B BF16 vs AWQ Benchmark", guardrail: "Auto-terminate <= 180m + tofu destroy", tone: "amber" }),
    ],
    edges: [
      { id: "m0-1", source: "host", target: "cache", animated: true },
      { id: "m0-2", source: "cache", target: "kind", animated: true },
      { id: "m0-3", source: "cache", target: "l4", animated: true, style: { strokeDasharray: "5 4" } },
    ],
  },
  m1: {
    nodes: [
      makeNode("client", 0, 50, { label: "Traffic Spike (λ)", role: "50 req/s burst vs 16 req/s capacity", guardrail: "Little's Law L = λW", tone: "cyan" }),
      makeNode("sem", 185, 50, { label: "Bounded Semaphore", role: "asyncio.Semaphore + 80ms timeout", guardrail: "Fail-fast HTTP 429 (<2ms) stops Zombie Work", tone: "rose" }),
      makeNode("app", 375, 50, { label: "FastAPI Wrapper", port: ":8000", role: "UID 10001 + ReadOnly RootFS", guardrail: "/healthz 200 vs /readyz 503 separation", tone: "emerald" }),
      makeNode("pvc", 565, 50, { label: "HF_HOME + /tmp", role: "PVC + emptyDir writable mounts", guardrail: "UV_COMPILE_BYTECODE=1 prebuilt", tone: "amber" }),
    ],
    edges: [
      { id: "m1-1", source: "client", target: "sem", animated: true },
      { id: "m1-2", source: "sem", target: "app", animated: true },
      { id: "m1-3", source: "app", target: "pvc", animated: true },
    ],
  },
  m2: {
    nodes: [
      makeNode("startup", 0, 15, { label: "startupProbe", port: ":8000/readyz", role: "Waits for model weight load", guardrail: "Prevents liveness CrashLoopBackOff", tone: "cyan" }),
      makeNode("ready", 185, 15, { label: "readinessProbe", port: ":8000/readyz", role: "Gates EndpointSlice traffic", guardrail: "Detects HF_HOME & queue saturation", tone: "emerald" }),
      makeNode("live", 370, 15, { label: "livenessProbe", port: ":8000/healthz", role: "Checks event loop alive only", guardrail: "Never tie liveness to queue depth", tone: "amber" }),
      makeNode("gpu", 185, 105, { label: "GPU Time-Slicing", role: "L4 / RTX 4050 + --enforce-eager", guardrail: "Saves ~1.5GB CUDA Graph tax per pod", tone: "rose" }),
    ],
    edges: [
      { id: "m2-1", source: "startup", target: "ready", animated: true },
      { id: "m2-2", source: "ready", target: "live", animated: true },
      { id: "m2-3", source: "ready", target: "gpu", animated: true },
    ],
  },
  m3: {
    nodes: [
      makeNode("api", 0, 50, { label: "vLLM V1 APIServer", port: ":8000", role: "Tokenization + HTTP SSE", guardrail: "Decoupled multiprocessing frontend", tone: "cyan" }),
      makeNode("core", 185, 50, { label: "EngineCore", role: "APC + Unified Chunked Prefill (ON)", guardrail: "RECOMPUTE preemption (SWAP removed)", tone: "emerald" }),
      makeNode("paged", 375, 10, { label: "PagedAttention", role: "16-token physical KV blocks", guardrail: "0% external fragmentation", tone: "cyan" }),
      makeNode("awq", 375, 95, { label: "AWQ + util 0.92", role: "16.00 GB KV Pool (4.76x)", guardrail: "Break-even 27.1% ($0.33/1M @ 50%)", tone: "amber" }),
    ],
    edges: [
      { id: "m3-1", source: "api", target: "core", animated: true },
      { id: "m3-2", source: "core", target: "paged", animated: true },
      { id: "m3-3", source: "core", target: "awq", animated: true },
    ],
  },
  m4: {
    nodes: [
      makeNode("gw", 0, 50, { label: "LiteLLM Proxy", port: ":4000", role: "Virtual Keys + Pre-call PDPA", guardrail: "Masks Thai 13-digit ID before cache", tone: "emerald" }),
      makeNode("redis", 185, 15, { label: "Redis Cache", port: ":6379", role: "Exact response cache + RPM/TPM", guardrail: "Keyed on sanitized messages only", tone: "cyan" }),
      makeNode("epp", 185, 95, { label: "K8s GAIE EPP", port: ":9002", role: "S(i) = HitRatio - Queue - KV%", guardrail: "Sheds Batch 429 when KV > 85%", tone: "amber" }),
      makeNode("p1", 385, 15, { label: "vllm-primary", port: ":8000", role: "Primary InferencePool Pod", guardrail: "stream_timeout: 3.0s, num_retries: 0", tone: "cyan" }),
      makeNode("p2", 385, 95, { label: "vllm-secondary", port: ":8000", role: "Automated Fallback Pod", guardrail: "Real failover ~3.0-3.5s (Mock ~60ms)", tone: "rose" }),
    ],
    edges: [
      { id: "m4-1", source: "gw", target: "redis", animated: true },
      { id: "m4-2", source: "gw", target: "epp", animated: true },
      { id: "m4-3", source: "epp", target: "p1", animated: true },
      { id: "m4-4", source: "epp", target: "p2", animated: true, style: { strokeDasharray: "5 4" } },
    ],
  },
  m5: {
    nodes: [
      makeNode("vllm", 0, 15, { label: "vLLM V1 /metrics", port: ":8000", role: "kv_cache_usage_perc & prefix_hits", guardrail: "Canonical V1 names (no V0 metrics)", tone: "cyan" }),
      makeNode("dcgm", 0, 95, { label: "NVIDIA DCGM", port: ":9400", role: "SM_ACTIVE vs DRAM_ACTIVE", guardrail: "Don't trust GPU_UTIL 98% alone", tone: "amber" }),
      makeNode("prom", 195, 55, { label: "Prometheus", port: ":9090", role: "14.4x Burn Rate (5m AND 1h)", guardrail: "Uses clamp_min(..., 1e-9)", tone: "rose" }),
      makeNode("graf", 390, 15, { label: "Grafana", port: ":3000", role: "TTFT/ITL + ITL fallback PromQL", guardrail: "Runbook RB-AI-005 linked", tone: "cyan" }),
      makeNode("keda", 390, 95, { label: "KEDA Scaler", role: "Dual Trigger: Queue>5 & KV>0.80", guardrail: "Scales 1->3 pods + preStop 60s drain", tone: "emerald" }),
    ],
    edges: [
      { id: "m5-1", source: "vllm", target: "prom", animated: true },
      { id: "m5-2", source: "dcgm", target: "prom", animated: true },
      { id: "m5-3", source: "prom", target: "graf", animated: true },
      { id: "m5-4", source: "prom", target: "keda", animated: true },
    ],
  },
  m6: {
    nodes: [
      makeNode("rt", 0, 15, { label: "tier-realtime", role: "Critical: p95 TTFT <800ms, ITL <30ms", guardrail: "Priority +100 protected", tone: "emerald" }),
      makeNode("bt", 0, 95, { label: "tier-batch", role: "Sheddable: Docs >=1k tok/s", guardrail: "Priority -10, shed 429 @ KV>85%", tone: "amber" }),
      makeNode("gw", 195, 55, { label: "SiamShield Gateway", port: ":4000", role: "PDPA + Redis + EPP + Failover", guardrail: "0 PII leaks (<THAI_ID_REDACTED>)", tone: "cyan" }),
      makeNode("pool", 395, 55, { label: "vLLM V1 AWQ + KEDA", port: ":8000", role: "Chunked Prefill 2048 + HF_HOME PVC", guardrail: "UID 10001 + Cost $0.33/1M @ 50%", tone: "emerald" }),
    ],
    edges: [
      { id: "m6-1", source: "rt", target: "gw", animated: true },
      { id: "m6-2", source: "bt", target: "gw", animated: true, style: { strokeDasharray: "5 4" } },
      { id: "m6-3", source: "gw", target: "pool", animated: true },
    ],
  },
};
