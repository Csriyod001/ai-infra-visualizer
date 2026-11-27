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
  gpu_vram_gb: number;
  gpu_memory_utilization: number;
  num_replicas: number;
  enforce_eager: boolean;
}

export interface BridgeVramParityResult {
  model_id: string;
  weights_gb: number;
  kv_cache_bytes_per_token: number;
  kv_cache_gb: number;
  overhead_gb: number;
  total_vram_gb: number;
  total_vram_gib: number;
  fits_gpu: boolean;
  max_concurrent_seqs_on_gpu: number;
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
