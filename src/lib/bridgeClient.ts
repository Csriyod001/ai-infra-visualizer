import type { SimulationSession, TraceSandboxConfig } from "@/engine/traceSchema";

export const DEFAULT_BRIDGE_URL = "http://127.0.0.1:8787";

export interface BridgeHealth {
  status: string;
  python_version: string;
  handbook_found: boolean;
  handbook_read_only: boolean;
  allowlisted_labs: string[];
}

export interface BridgeServiceStatus {
  id: string;
  name: string;
  host: string;
  port: number;
  reachable: boolean;
}

export interface BridgeLabInfo {
  id: string;
  module: string;
  title: string;
  command_preview: string;
}

export interface BridgeLabRunResult {
  lab_id: string;
  exit_code: number;
  duration_ms: number;
  stdout: string;
  stderr: string;
}

export interface BridgeVllmMetricsResponse {
  reachable: boolean;
  url: string;
  source: string;
  disclaimer: string;
  metrics: Record<string, number> | null;
  error: string | null;
}

export interface BridgeVramParityRequest {
  model_id: string;
  weight_precision: string;
  kv_precision: string;
  seq_len: number;
  concurrent_seqs: number;
  gpu_vram_gib: number;
  gpu_memory_utilization: number;
  num_replicas: number;
  enforce_eager: boolean;
  runtime_overhead_gib?: number;
}

export interface BridgeVramParityResult {
  model_id: string;
  weights_gib: number;
  kv_cache_bytes_per_token: number;
  kv_cache_gib: number;
  overhead_gib: number;
  total_vram_gib: number;
  total_vram_gb: number;
  available_kv_pool_gib: number;
  max_kv_tokens_on_gpu: number;
  fits_gpu: boolean;
  max_concurrent_seqs_on_gpu: number;
  max_concurrent_per_replica: number;
  source: string;
}

export function normalizeBridgeUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, "");
  return trimmed || DEFAULT_BRIDGE_URL;
}

async function fetchJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 3000,
): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: ctrl.signal });
    if (!resp.ok) {
      const detail = await resp.text().catch(() => "");
      throw new Error(`HTTP ${resp.status}${detail ? `: ${detail.slice(0, 120)}` : ""}`);
    }
    return (await resp.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export const checkBridgeHealth = (baseUrl = DEFAULT_BRIDGE_URL) =>
  fetchJson<BridgeHealth>(`${normalizeBridgeUrl(baseUrl)}/api/health`);

export const fetchBridgeServices = (baseUrl = DEFAULT_BRIDGE_URL) =>
  fetchJson<{ services: BridgeServiceStatus[] }>(`${normalizeBridgeUrl(baseUrl)}/api/services`);

export const fetchBridgeLabs = (baseUrl = DEFAULT_BRIDGE_URL) =>
  fetchJson<{ labs: BridgeLabInfo[] }>(`${normalizeBridgeUrl(baseUrl)}/api/labs`);

export const runBridgeLab = (baseUrl: string, labId: string) =>
  fetchJson<BridgeLabRunResult>(
    `${normalizeBridgeUrl(baseUrl)}/api/labs/${encodeURIComponent(labId)}/run`,
    { method: "POST" },
    16000,
  );

export const fetchLiveVllmMetrics = (
  baseUrl = DEFAULT_BRIDGE_URL,
  targetUrl = "http://127.0.0.1:8000/metrics",
) =>
  fetchJson<BridgeVllmMetricsResponse>(
    `${normalizeBridgeUrl(baseUrl)}/api/metrics/vllm?url=${encodeURIComponent(targetUrl)}`,
  );

export const runPythonVramParity = (
  baseUrl: string,
  payload: BridgeVramParityRequest,
) =>
  fetchJson<BridgeVramParityResult>(
    `${normalizeBridgeUrl(baseUrl)}/api/parity/vram`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    5000,
  );

export interface HandbookFileLine {
  num: number;
  text: string;
}

export interface BridgeHandbookFileResponse {
  path: string;
  language: string;
  totalLines: number;
  highlightStart: number | null;
  highlightEnd: number | null;
  lines: HandbookFileLine[];
}

export interface BridgeLiveProbePayload {
  target_url: string;
  metrics_url: string;
  model?: string;
  prompt: string;
  api_key?: string;
  max_tokens?: number;
  chapter_id: string;
}

export function normalizeHandbookPath(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/^\.\.\/handbook\//, "")
    .replace(/^\.\/handbook\//, "")
    .replace(/^handbook\//, "");
}

export const runPythonTrace = (
  baseUrl: string,
  moduleId: string,
  scenarioId: string,
  config: TraceSandboxConfig = {},
) =>
  fetchJson<SimulationSession>(
    `${normalizeBridgeUrl(baseUrl)}/api/trace/${encodeURIComponent(moduleId)}/${encodeURIComponent(scenarioId)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config }),
    },
    10000,
  );

export const fetchHandbookFile = (
  baseUrl: string,
  rawPath: string,
  symbol?: string,
  lineHint?: string,
) => {
  const params = new URLSearchParams({ path: normalizeHandbookPath(rawPath) });
  if (symbol) params.set("symbol", symbol);
  if (lineHint) params.set("line_hint", lineHint);
  return fetchJson<BridgeHandbookFileResponse>(
    `${normalizeBridgeUrl(baseUrl)}/api/handbook/file?${params.toString()}`,
    {},
    5000,
  );
};

export const runLiveProbeRequest = (
  baseUrl: string,
  payload: BridgeLiveProbePayload,
) =>
  fetchJson<SimulationSession>(
    `${normalizeBridgeUrl(baseUrl)}/api/live/probe-request`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    8000,
  );
