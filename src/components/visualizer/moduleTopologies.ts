import type { Edge, Node } from "@xyflow/react";
import type { NodeTone, TopoNodeMeta } from "@/engine/traceSchema";

export type { NodeTone, TopoNodeMeta };

export interface ModuleTopology {
  nodes: Node<TopoNodeMeta>[];
  edges: Edge[];
}

function makeNode(id: string, x: number, y: number, meta: TopoNodeMeta): Node<TopoNodeMeta> {
  return {
    id,
    type: "topo",
    position: { x, y },
    data: meta,
  };
}

export const MODULE_TOPOLOGIES: Record<string, ModuleTopology> = {
  m0: {
    nodes: [
      makeNode("host", 0, 50, {
        label: "Host 16GB / 32GB",
        role: "Local Workstation (WSL2/Linux)",
        guardrail: "16GB safe: never run >1 vllm-cpu pod",
        tone: "cyan",
        specs: { OS: "Linux / WSL2", SafeMock: "6.36 GB", OomTrap: "25.2 GB" },
      }),
      makeNode("cache", 190, 50, {
        label: "HF_HOME Cache",
        role: "/tmp/ai-infra-hf-cache -> /cache/huggingface",
        guardrail: "Mounted RW to avoid re-downloading weights",
        tone: "emerald",
        specs: { HostPath: "/tmp/ai-infra-hf-cache", Container: "/cache/huggingface" },
      }),
      makeNode("kind", 390, 10, {
        label: "Kind Cluster",
        role: "ai-platform-local + Mock vLLM (<80MB)",
        guardrail: "85% Local Path ($0 budget)",
        tone: "emerald",
        specs: { Cluster: "ai-platform-local", ColdStart: "9.19s (24.7x)" },
      }),
      makeNode("l4", 390, 95, {
        label: "Cloud L4 22.50 GiB (24 GiB raw)",
        role: "Qwen2.5-7B BF16 vs AWQ Benchmark",
        guardrail: "Auto-terminate <= 180m + tofu destroy",
        tone: "amber",
        specs: { Rate: "$0.85/hr", TTL: "<= 180 min" },
      }),
    ],
    edges: [
      { id: "m0-1", source: "host", target: "cache", type: "packet", animated: true },
      { id: "m0-2", source: "cache", target: "kind", type: "packet", animated: true },
      { id: "m0-3", source: "cache", target: "l4", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
      { id: "m0-4", source: "kind", target: "l4", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
    ],
  },
  m1: {
    nodes: [
      makeNode("client", 0, 50, {
        label: "Traffic Spike (λ)",
        role: "50 req/s burst vs 16 req/s capacity",
        guardrail: "Little's Law L = λW",
        tone: "cyan",
        specs: { Burst: "50 req/s", Capacity: "16 req/s" },
      }),
      makeNode("sem", 190, 50, {
        label: "Bounded Semaphore",
        role: "asyncio.Semaphore + 80ms timeout",
        guardrail: "Fail-fast HTTP 429 (<2ms) stops Zombie Work",
        tone: "rose",
        specs: { MaxConcurrent: "8", Timeout: "80ms" },
      }),
      makeNode("app", 385, 50, {
        label: "FastAPI Wrapper",
        port: ":8000",
        role: "UID 10001 + ReadOnly RootFS",
        guardrail: "/healthz 200 vs /readyz 503 separation",
        tone: "emerald",
        specs: { UID: "10001", RootFS: "readOnly" },
      }),
      makeNode("pvc", 580, 50, {
        label: "HF_HOME + /tmp",
        role: "PVC + emptyDir writable mounts",
        guardrail: "UV_COMPILE_BYTECODE=1 prebuilt",
        tone: "amber",
        specs: { PVC: "hf-model-cache-pvc", Writable: "/cache + /tmp" },
      }),
    ],
    edges: [
      { id: "m1-1", source: "client", target: "sem", type: "packet", animated: true },
      { id: "m1-2", source: "sem", target: "app", type: "packet", animated: true },
      { id: "m1-3", source: "app", target: "pvc", type: "packet", animated: true },
      { id: "m1-4", source: "client", target: "app", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
    ],
  },
  m2: {
    nodes: [
      makeNode("startup", 0, 15, {
        label: "startupProbe",
        port: ":8000/readyz",
        role: "Waits for model weight load",
        guardrail: "Prevents liveness CrashLoopBackOff",
        tone: "cyan",
        specs: { Path: "/readyz", MaxWait: "150s (30x5s)" },
      }),
      makeNode("ready", 190, 15, {
        label: "readinessProbe",
        port: ":8000/readyz",
        role: "Gates EndpointSlice traffic",
        guardrail: "Detects HF_HOME & queue saturation",
        tone: "emerald",
        specs: { Path: "/readyz", Drain: "preStop sleep 5" },
      }),
      makeNode("live", 380, 15, {
        label: "livenessProbe",
        port: ":8000/healthz",
        role: "Checks event loop alive only",
        guardrail: "Never tie liveness to queue depth",
        tone: "amber",
        specs: { Path: "/healthz", Scope: "Event loop only" },
      }),
      makeNode("gpu", 190, 105, {
        label: "GPU Time-Slicing",
        role: "L4 / RTX 4050 + --enforce-eager",
        guardrail: "Saves ~1.5 GiB CUDA Graph tax per pod",
        tone: "rose",
        specs: { EagerTax: "0.7 GiB/pod", GraphTax: "2.2 GiB/pod" },
      }),
    ],
    edges: [
      { id: "m2-1", source: "startup", target: "ready", type: "packet", animated: true },
      { id: "m2-2", source: "ready", target: "live", type: "packet", animated: true },
      { id: "m2-3", source: "ready", target: "gpu", type: "packet", animated: true },
      { id: "m2-4", source: "startup", target: "gpu", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
      { id: "m2-5", source: "live", target: "gpu", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
    ],
  },
  m3: {
    nodes: [
      makeNode("api", 0, 50, {
        label: "vLLM V1 APIServer",
        port: ":8000",
        role: "Tokenization + HTTP SSE",
        guardrail: "Decoupled multiprocessing frontend",
        tone: "cyan",
        specs: { Engine: "vLLM V1", Port: ":8000 SSE" },
      }),
      makeNode("core", 190, 50, {
        label: "EngineCore",
        role: "APC + Unified Chunked Prefill (ON)",
        guardrail: "RECOMPUTE preemption (SWAP removed)",
        tone: "emerald",
        specs: { Preemption: "RECOMPUTE", ChunkSize: "2048 tok" },
      }),
      makeNode("paged", 385, 10, {
        label: "PagedAttention",
        role: "16-token physical KV blocks",
        guardrail: "0% external fragmentation",
        tone: "cyan",
        specs: { BlockSize: "16 tokens", Hashing: "Chained SHA-256" },
      }),
      makeNode("awq", 385, 95, {
        label: "AWQ + util 0.92",
        role: "13.82 GiB KV Pool (4.41x)",
        guardrail: "Break-even 27.1% ($0.33/1M @ 50%)",
        tone: "amber",
        specs: { KVPool: "13.82 GiB", BreakEven: "27.1%" },
      }),
    ],
    edges: [
      { id: "m3-1", source: "api", target: "core", type: "packet", animated: true },
      { id: "m3-2", source: "core", target: "paged", type: "packet", animated: true },
      { id: "m3-3", source: "core", target: "awq", type: "packet", animated: true },
      { id: "m3-4", source: "paged", target: "awq", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
    ],
  },
  m4: {
    nodes: [
      makeNode("gw", 0, 50, {
        label: "LiteLLM Proxy",
        port: ":4000",
        role: "Virtual Keys + pre_call/post_call PDPA",
        guardrail: "NFKC + (?<!\\d)...(?!\\d) + Thai digits",
        tone: "emerald",
        specs: { Port: ":4000", Hook: "PDPA Layer-1" },
      }),
      makeNode("redis", 190, 15, {
        label: "Redis Cache",
        port: ":6379",
        role: "Exact response cache + RPM/TPM",
        guardrail: "Keyed on sanitized messages only",
        tone: "cyan",
        specs: { Port: ":6379", KeyScope: "Sanitized only" },
      }),
      makeNode("epp", 190, 95, {
        label: "GAIE v1.0.0 EPP",
        port: ":9002",
        role: "InferenceObjective v1alpha2 (spec.poolRef)",
        guardrail: "ai-inference-gateway:8080/v1 (~1-2ms hop)",
        tone: "amber",
        specs: { Objective: "x-gateway-inference-objective", ShedAt: "KV >= 85%" },
      }),
      makeNode("p1", 395, 15, {
        label: "vllm-primary",
        port: ":8000",
        role: "Primary InferencePool Pod",
        guardrail: "stream_timeout: 3.0s, num_retries: 0",
        tone: "cyan",
        specs: { Timeout: "3.0s", Retries: "0" },
      }),
      makeNode("p2", 395, 95, {
        label: "vllm-secondary",
        port: ":8000",
        role: "Automated Fallback Pod",
        guardrail: "Real failover ~3.0-3.5s (Mock ~60ms)",
        tone: "rose",
        specs: { Role: "Fallback", MockDelay: "~60ms" },
      }),
    ],
    edges: [
      { id: "m4-1", source: "gw", target: "redis", type: "packet", animated: true },
      { id: "m4-2", source: "gw", target: "epp", type: "packet", animated: true },
      { id: "m4-3", source: "epp", target: "p1", type: "packet", animated: true },
      { id: "m4-4", source: "epp", target: "p2", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
      { id: "m4-5", source: "gw", target: "p1", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
    ],
  },
  m5: {
    nodes: [
      makeNode("vllm", 0, 15, {
        label: "vLLM V1 /metrics",
        port: ":8000",
        role: "kv_cache_usage_perc & prefix_hits",
        guardrail: "Canonical V1 names (no V0 metrics)",
        tone: "cyan",
        specs: { Endpoint: ":8000/metrics", Schema: "vLLM V1" },
      }),
      makeNode("dcgm", 0, 95, {
        label: "NVIDIA DCGM",
        port: ":9400",
        role: "SM_ACTIVE + XID/ECC/Clock Faults",
        guardrail: "Watch XID > 0 & ECC DBE > 0",
        tone: "amber",
        specs: { Endpoint: ":9400/metrics", Faults: "XID/ECC/Throttle" },
      }),
      makeNode("prom", 200, 55, {
        label: "Prometheus",
        port: ":9090",
        role: "14.4x Burn Rate (5m AND 1h)",
        guardrail: "Uses clamp_min(..., 1e-9)",
        tone: "rose",
        specs: { Scrape: "15s", BurnGate: "5m AND 1h" },
      }),
      makeNode("graf", 400, 15, {
        label: "Grafana",
        port: ":3000",
        role: "TTFT/ITL + ITL fallback PromQL",
        guardrail: "Runbook RB-AI-005 linked",
        tone: "cyan",
        specs: { Port: ":3000", Runbook: "RB-AI-005" },
      }),
      makeNode("keda", 400, 95, {
        label: "KEDA Scaler",
        role: "Dual Trigger: Queue>5 & KV>0.80",
        guardrail: "stabilizationWindowSeconds: 300 (3->1)",
        tone: "emerald",
        specs: { Triggers: "Q>5 | KV>0.80", ScaleDown: "300s window" },
      }),
    ],
    edges: [
      { id: "m5-1", source: "vllm", target: "prom", type: "packet", animated: true },
      { id: "m5-2", source: "dcgm", target: "prom", type: "packet", animated: true },
      { id: "m5-3", source: "prom", target: "graf", type: "packet", animated: true },
      { id: "m5-4", source: "prom", target: "keda", type: "packet", animated: true },
      { id: "m5-5", source: "keda", target: "vllm", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
      { id: "m5-6", source: "vllm", target: "dcgm", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
    ],
  },
  m6: {
    nodes: [
      makeNode("rt", 0, 15, {
        label: "tier-realtime",
        role: "Critical: p95 TTFT <800ms, ITL <30ms",
        guardrail: "Priority +100 protected",
        tone: "emerald",
        specs: { Priority: "+100", TTFT_SLO: "<800ms" },
      }),
      makeNode("bt", 0, 95, {
        label: "tier-batch",
        role: "Sheddable: Docs >=1k tok/s",
        guardrail: "Priority -10, shed 429 @ KV>85%",
        tone: "amber",
        specs: { Priority: "-10", ShedPolicy: "HTTP 429" },
      }),
      makeNode("gw", 200, 55, {
        label: "SiamShield Gateway",
        port: ":4000",
        role: "PDPA + Redis + EPP + Failover",
        guardrail: "0 PII leaks (<THAI_ID_REDACTED>)",
        tone: "cyan",
        specs: { Port: ":4000", Failover: "3.0s" },
      }),
      makeNode("pool", 405, 55, {
        label: "vLLM V1 AWQ + KEDA",
        port: ":8000",
        role: "T_step(2048) 260-380ms · HF_HOME PVC",
        guardrail: "13.82 GiB (4.41x) + Cost $0.33/1M @ 50%",
        tone: "emerald",
        specs: { KVPool: "13.82 GiB", ScaleMax: "3 pods" },
      }),
    ],
    edges: [
      { id: "m6-1", source: "rt", target: "gw", type: "packet", animated: true },
      { id: "m6-2", source: "bt", target: "gw", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
      { id: "m6-3", source: "gw", target: "pool", type: "packet", animated: true },
    ],
  },
  m7: {
    nodes: [
      makeNode("cq-train", 0, 15, {
        label: "training-team-cq",
        role: "Nominal 4 · Lend 4 · Priority 1000",
        guardrail: "borrowWithinCohort: LowerPriority · reclaim: Any",
        tone: "cyan",
        specs: { Nominal: "4 GPUs", Priority: "1000" },
      }),
      makeNode("cq-res", 0, 100, {
        label: "research-team-cq",
        role: "Nominal 2 · Borrow 4 · Priority 100",
        guardrail: "PID-1 exec python3 + os.replace() PVC -> exit 143",
        tone: "amber",
        specs: { Nominal: "2 GPUs", BorrowMax: "+4 GPUs" },
      }),
      makeNode("kueue", 195, 55, {
        label: "Kueue Manager",
        role: "gpu-shared-cohort (6 GPUs) · Gang Admission",
        guardrail: "suspend: true until ClusterQueue admits workload",
        tone: "emerald",
        specs: { Cohort: "gpu-shared-cohort", GracePeriod: "60s" },
      }),
      makeNode("dra", 395, 55, {
        label: "K8s Sched + DRA v1",
        role: "DeviceClass + ResourceClaimTemplate (CEL)",
        guardrail: 'compareTo(quantity("20Gi")) >= 0 + CDI bind',
        tone: "cyan",
        specs: { API: "resource.k8s.io/v1", Driver: "gpu.nvidia.com" },
      }),
      makeNode("nodes", 595, 55, {
        label: "GPU / Slurm Pool",
        role: "L4 24Gi · Slurm c1/c2 · /cache/huggingface",
        guardrail: "srun --ntasks=2 --requeue · Xid 79 Drain/Resume",
        tone: "emerald",
        specs: { Nodes: "L4 + c[1-2]", Checkpoint: "/cache/huggingface" },
      }),
    ],
    edges: [
      { id: "m7-1", source: "cq-train", target: "kueue", type: "packet", animated: true },
      { id: "m7-2", source: "cq-res", target: "kueue", type: "packet", animated: true },
      { id: "m7-3", source: "kueue", target: "dra", type: "packet", animated: true },
      { id: "m7-4", source: "dra", target: "nodes", type: "packet", animated: true },
      { id: "m7-5", source: "kueue", target: "nodes", type: "packet", animated: true, style: { strokeDasharray: "5 4" } },
    ],
  },
};
