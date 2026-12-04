import { useEffect, useState } from "react";
import { Activity, AlertTriangle, Play, Plug, RefreshCw, Server, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { StatusBanner } from "@/components/ui/status-banner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MODEL_CATALOG, calculateVramSizing } from "@/engine/vram";
import {
  DEFAULT_BRIDGE_URL,
  checkBridgeHealth,
  fetchBridgeLabs,
  fetchBridgeServices,
  fetchLiveVllmMetrics,
  runBridgeLab,
  runPythonVramParity,
  type BridgeHealth,
  type BridgeLabInfo,
  type BridgeLabRunResult,
  type BridgeServiceStatus,
  type BridgeVllmMetricsResponse,
} from "@/lib/bridgeClient";
import { useHandbookStore } from "@/store/useHandbookStore";

interface ParityCheckRow {
  label: string;
  tsTotalGib: number;
  pyTotalGib: number;
  tsMaxC: number;
  pyMaxC: number;
  tsFits: boolean;
  pyFits: boolean;
  diffGib: number;
}

export default function LiveBridgeModal() {
  const bridgeOpen = useHandbookStore((s) => s.bridgeOpen);
  const setBridgeOpen = useHandbookStore((s) => s.setBridgeOpen);
  const bridgeConnected = useHandbookStore((s) => s.bridgeConnected);
  const setBridgeConnected = useHandbookStore((s) => s.setBridgeConnected);

  const [bridgeUrl, setBridgeUrl] = useState(DEFAULT_BRIDGE_URL);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [health, setHealth] = useState<BridgeHealth | null>(null);
  const [services, setServices] = useState<BridgeServiceStatus[]>([]);
  const [labs, setLabs] = useState<BridgeLabInfo[]>([]);
  const [runningLab, setRunningLab] = useState<string | null>(null);
  const [labResult, setLabResult] = useState<BridgeLabRunResult | null>(null);
  const [metricsResp, setMetricsResp] = useState<BridgeVllmMetricsResponse | null>(null);
  const [parityRows, setParityRows] = useState<ParityCheckRow[] | null>(null);
  const [parityError, setParityError] = useState<string | null>(null);
  const [runningParity, setRunningParity] = useState(false);

  // Re-hydrate services & allowlisted labs if modal was closed and re-opened while connected
  useEffect(() => {
    if (!bridgeOpen || !bridgeConnected || labs.length > 0) return;
    let cancelled = false;
    setConnecting(true);
    Promise.all([
      checkBridgeHealth(bridgeUrl),
      fetchBridgeServices(bridgeUrl),
      fetchBridgeLabs(bridgeUrl),
    ])
      .then(([h, svc, labList]) => {
        if (cancelled) return;
        setHealth(h);
        setServices(svc.services);
        setLabs(labList.labs);
        setConnectError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setBridgeConnected(false);
        setHealth(null);
        setServices([]);
        setLabs([]);
        setConnectError(
          err instanceof Error ? err.message : "ไม่พบ Local FastAPI Bridge (กำลังทำงานในโหมด Standalone)",
        );
      })
      .finally(() => {
        if (!cancelled) setConnecting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bridgeOpen, bridgeConnected, bridgeUrl, labs.length, setBridgeConnected]);

  const handleConnect = async () => {
    setConnecting(true);
    setConnectError(null);
    try {
      const [h, svc, labList] = await Promise.all([
        checkBridgeHealth(bridgeUrl),
        fetchBridgeServices(bridgeUrl),
        fetchBridgeLabs(bridgeUrl),
      ]);
      setHealth(h);
      setServices(svc.services);
      setLabs(labList.labs);
      setBridgeConnected(true);
    } catch (err) {
      setBridgeConnected(false);
      setHealth(null);
      setConnectError(
        err instanceof Error ? err.message : "ไม่พบ Local FastAPI Bridge (กำลังทำงานในโหมด Standalone)",
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleRunLab = async (labId: string) => {
    setRunningLab(labId);
    try {
      const res = await runBridgeLab(bridgeUrl, labId);
      setLabResult(res);
    } catch (err) {
      setLabResult({
        lab_id: labId,
        exit_code: -1,
        duration_ms: 0,
        stdout: "",
        stderr: err instanceof Error ? err.message : "Lab execution failed",
      });
    } finally {
      setRunningLab(null);
    }
  };

  const handleFetchMetrics = async () => {
    try {
      const res = await fetchLiveVllmMetrics(bridgeUrl);
      setMetricsResp(res);
    } catch (err) {
      setMetricsResp({
        reachable: false,
        url: "http://127.0.0.1:8000/metrics",
        source: "live-local-endpoint",
        disclaimer: "SPEC Guardrail #10: Mock pod numbers are NOT production GPU SLA.",
        metrics: null,
        error: err instanceof Error ? err.message : "Failed to scrape metrics",
      });
    }
  };

  const handleRunParity = async () => {
    setRunningParity(true);
    setParityError(null);
    const vectors = [
      {
        label: "Llama-3.1-8B FP16 (S=8192, C=32)",
        model_id: "meta-llama/Llama-3.1-8B-Instruct",
        weight_precision: "fp16",
        kv_precision: "fp16",
        seq_len: 8192,
        concurrent_seqs: 32,
        gpu_vram_gib: 22.5,
        gpu_memory_utilization: 1.0,
        num_replicas: 1,
        enforce_eager: false,
      },
      {
        label: "Qwen2.5-7B AWQ (S=4096, C=32)",
        model_id: "Qwen/Qwen2.5-7B-Instruct",
        weight_precision: "int4_awq",
        kv_precision: "fp16",
        seq_len: 4096,
        concurrent_seqs: 32,
        gpu_vram_gib: 22.5,
        gpu_memory_utilization: 0.92,
        num_replicas: 1,
        enforce_eager: false,
      },
      {
        label: "Qwen2.5-7B FP8 W+KV (S=4096, C=32)",
        model_id: "Qwen/Qwen2.5-7B-Instruct",
        weight_precision: "fp8",
        kv_precision: "fp8",
        seq_len: 4096,
        concurrent_seqs: 32,
        gpu_vram_gib: 22.5,
        gpu_memory_utilization: 0.92,
        num_replicas: 1,
        enforce_eager: false,
      },
      {
        label: "4× Time-Sliced 0.5B Eager (u=0.80)",
        model_id: "Qwen/Qwen2.5-0.5B-Instruct",
        weight_precision: "bf16",
        kv_precision: "fp16",
        seq_len: 2048,
        concurrent_seqs: 8,
        gpu_vram_gib: 22.5,
        gpu_memory_utilization: 0.8,
        num_replicas: 4,
        enforce_eager: true,
      },
    ] as const;

    try {
      const rows: ParityCheckRow[] = [];
      for (const v of vectors) {
        const ts = calculateVramSizing(MODEL_CATALOG[v.model_id], {
          weightPrecision: v.weight_precision,
          kvPrecision: v.kv_precision,
          seqLen: v.seq_len,
          concurrentSeqs: v.concurrent_seqs,
          gpuVramGib: v.gpu_vram_gib,
          gpuMemoryUtilization: v.gpu_memory_utilization,
          numReplicas: v.num_replicas,
          enforceEager: v.enforce_eager,
        });
        const py = await runPythonVramParity(bridgeUrl, v);
        rows.push({
          label: v.label,
          tsTotalGib: ts.totalVramGib,
          pyTotalGib: py.total_vram_gib,
          tsMaxC: ts.maxConcurrentSeqsOnGpu,
          pyMaxC: py.max_concurrent_seqs_on_gpu,
          tsFits: ts.fitsGpu,
          pyFits: py.fits_gpu,
          diffGib: Math.abs(Number((ts.totalVramGib - py.total_vram_gib).toFixed(2))),
        });
      }
      setParityRows(rows);
    } catch (err) {
      setParityError(err instanceof Error ? err.message : "Failed to verify Python VRAM parity");
    } finally {
      setRunningParity(false);
    }
  };

  return (
    <Dialog open={bridgeOpen} onOpenChange={setBridgeOpen}>
      <DialogContent className="max-h-[88vh] overflow-y-auto overscroll-contain p-4 sm:max-w-2xl sm:p-6">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-10">
            <Plug className="h-4 w-4 text-primary" aria-hidden="true" />
            <DialogTitle className="text-base">Optional Local FastAPI Live Bridge</DialogTitle>
            <Badge
              data-testid="bridge-status-badge"
              tone={bridgeConnected ? "emerald" : "cyan"}
              className="font-semibold"
            >
              {bridgeConnected ? "Bridge Live" : "Standalone Mode"}
            </Badge>
          </div>
          <DialogDescription className="text-xs">
            เชื่อมต่อแบบทางเลือกกับ Local Python Labs &amp; Live vLLM V1 `/metrics` (Read-only SSOT)
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="status" className="w-full">
          <TabsList className="grid w-full grid-cols-2 gap-1 sm:grid-cols-4 text-xs">
            <TabsTrigger value="status" className="min-h-10 sm:min-h-9 text-xs">
              Status &amp; Ports
            </TabsTrigger>
            <TabsTrigger value="labs" className="min-h-10 sm:min-h-9 text-xs">
              Python Labs
            </TabsTrigger>
            <TabsTrigger value="metrics" className="min-h-10 sm:min-h-9 text-xs">
              V1 /metrics
            </TabsTrigger>
            <TabsTrigger value="parity" className="min-h-10 sm:min-h-9 text-xs">
              VRAM Parity
            </TabsTrigger>
          </TabsList>

          {/* Tab 1: Status & Canonical Ports */}
          <TabsContent value="status" className="space-y-3 pt-2 text-xs">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label htmlFor="bridge-url-input" className="sr-only">
                Local Bridge URL
              </label>
              <Input
                id="bridge-url-input"
                type="url"
                spellCheck={false}
                autoComplete="off"
                value={bridgeUrl}
                onChange={(e) => {
                  setBridgeUrl(e.target.value);
                  if (bridgeConnected) {
                    setBridgeConnected(false);
                    setHealth(null);
                    setServices([]);
                    setLabs([]);
                  }
                }}
                className="h-10 min-w-0 flex-1 font-mono text-xs sm:h-9"
              />
              <Button
                type="button"
                size="default"
                data-testid="bridge-connect-btn"
                onClick={handleConnect}
                disabled={connecting}
                className="h-10 w-full sm:h-9 sm:w-auto"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${connecting ? "animate-spin" : ""}`} aria-hidden="true" />
                {connecting ? "Connecting…" : bridgeConnected ? "Refresh" : "Connect Bridge"}
              </Button>
            </div>

            {connectError && (
              <StatusBanner
                role="alert"
                aria-live="polite"
                tone="amber"
                icon={<AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                <div className="space-y-1">
                  <div>{connectError}</div>
                  <div className="text-[11px] text-muted-foreground">
                    รัน <code className="font-mono text-foreground">pnpm bridge:dev</code> ในเทอร์มินัลแล้วกด{" "}
                    <strong>Connect Bridge</strong> อีกครั้ง
                  </div>
                </div>
              </StatusBanner>
            )}

            <div className="space-y-2.5 rounded-[var(--radius-container)] border border-border bg-secondary/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  วิธีเปิดใช้งาน Local Bridge (Optional)
                </span>
                <CopyButton text="pnpm bridge:dev" size="sm" />
              </div>
              <pre className="overflow-x-auto rounded-[var(--radius-control)] border border-border bg-[var(--code-bg)] p-2.5 font-mono text-[11px] text-foreground">
                <code>pnpm bridge:dev</code>
              </pre>
              {health && (
                <StatusBanner
                  tone="emerald"
                  icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="font-mono tabular-nums text-[11px]"
                >
                  Python {health.python_version} · Read-only SSOT: {String(health.handbook_read_only)}
                </StatusBanner>
              )}
            </div>

            {services.length > 0 ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {services.map((svc) => (
                  <div
                    key={svc.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Server className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="truncate font-medium text-foreground">{svc.name}</span>
                      <code className="font-mono text-[10px] tabular-nums text-muted-foreground">
                        :{svc.port}
                      </code>
                    </div>
                    <Badge
                      tone={svc.reachable ? "emerald" : "neutral"}
                      className="font-mono text-[10px] font-semibold"
                    >
                      {svc.reachable ? "UP" : "OFFLINE"}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              !bridgeConnected && (
                <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-2.5 text-[11px] text-muted-foreground">
                  หลังเชื่อมต่อแล้ว ระบบจะแสดงสถานะพอร์ต local (<code className="font-mono">:8787</code>,{" "}
                  <code className="font-mono">:8000</code>, <code className="font-mono">:4000</code>,{" "}
                  <code className="font-mono">:9090</code>, <code className="font-mono">:3000</code>) ที่นี่
                </div>
              )
            )}
          </TabsContent>

          {/* Tab 2: Allowlisted Python Labs */}
          <TabsContent value="labs" className="space-y-3 pt-2 text-xs">
            {!bridgeConnected ? (
              <StatusBanner tone="cyan" icon={<Plug className="h-3.5 w-3.5" aria-hidden="true" />}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    กรุณาเชื่อมต่อ Bridge ก่อนรัน Python Labs (โหมด Standalone ใช้งาน Simulator ทั้งหมดได้ตามปกติ)
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={connecting}
                    onClick={handleConnect}
                    className="h-10 shrink-0 px-3 text-xs sm:h-8"
                  >
                    <RefreshCw className={`h-3 w-3 ${connecting ? "animate-spin" : ""}`} aria-hidden="true" />
                    {connecting ? "Connecting…" : "Connect Bridge"}
                  </Button>
                </div>
              </StatusBanner>
            ) : labs.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-3 text-[11px] text-muted-foreground">
                <span>ไม่พบรายการ Python Labs จาก Bridge</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={connecting}
                  onClick={handleConnect}
                  className="h-10 px-3 text-xs sm:h-8"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Refresh
                </Button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {labs.map((lab) => (
                    <div
                      key={lab.id}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/40 p-3"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-foreground">
                          [{lab.module}] {lab.title}
                        </div>
                        <div className="truncate font-mono text-[10px] text-muted-foreground">
                          {lab.command_preview}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        data-testid={`bridge-run-${lab.id}`}
                        disabled={runningLab !== null}
                        onClick={() => handleRunLab(lab.id)}
                        className="h-10 shrink-0 px-3 sm:h-8"
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        {runningLab === lab.id ? "Running…" : "Run"}
                      </Button>
                    </div>
                  ))}
                </div>

                {labResult ? (
                  <div
                    data-testid="bridge-lab-output"
                    className="space-y-2 rounded-[var(--radius-container)] border border-border bg-[var(--code-bg)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="font-bold text-foreground">Lab: {labResult.lab_id}</span>
                      <Badge
                        tone={labResult.exit_code === 0 ? "emerald" : "rose"}
                        className="font-mono tabular-nums text-[10px] font-bold"
                      >
                        Exit {labResult.exit_code} · {labResult.duration_ms} ms
                      </Badge>
                    </div>
                    <pre className="max-h-56 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-foreground">
                      {labResult.stdout || labResult.stderr}
                    </pre>
                  </div>
                ) : (
                  <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-2.5 text-[11px] text-muted-foreground">
                    เลือกกด <strong>Run</strong> บน Lab ด้านบนเพื่อดู stdout/stderr และ exit code แบบเรียลไทม์
                  </div>
                )}
              </>
            )}
          </TabsContent>

          {/* Tab 3: Live vLLM V1 /metrics */}
          <TabsContent value="metrics" className="space-y-3 pt-2 text-xs">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-muted-foreground">
                Scrape <code className="font-mono text-foreground">http://127.0.0.1:8000/metrics</code> (vLLM V1)
              </span>
              <Button
                type="button"
                size="sm"
                disabled={!bridgeConnected}
                onClick={handleFetchMetrics}
                className="h-10 w-full sm:h-8 sm:w-auto"
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                Scrape V1 /metrics
              </Button>
            </div>
            <StatusBanner tone="amber" icon={<AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}>
              SPEC Guardrail #10: ตัวเลขจาก Mock Pod (boot 8–10s, failover ~60ms) ห้ามนำไปอ้างเป็น Production GPU SLA
            </StatusBanner>
            {!bridgeConnected ? (
              <StatusBanner tone="cyan" icon={<Plug className="h-3.5 w-3.5" aria-hidden="true" />}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>เชื่อมต่อ Bridge เพื่อ scrape metrics จากพอร์ต 8000</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={connecting}
                    onClick={handleConnect}
                    className="h-10 shrink-0 px-3 text-xs sm:h-8"
                  >
                    <RefreshCw className={`h-3 w-3 ${connecting ? "animate-spin" : ""}`} aria-hidden="true" />
                    {connecting ? "Connecting…" : "Connect Bridge"}
                  </Button>
                </div>
              </StatusBanner>
            ) : !metricsResp ? (
              <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-2.5 text-[11px] text-muted-foreground">
                กด <strong>Scrape V1 /metrics</strong> เพื่ออ่านค่า <code className="font-mono">vllm:num_requests_waiting</code> และ{" "}
                <code className="font-mono">kv_cache_usage_perc</code> จาก local pod
              </div>
            ) : (
              <div className="space-y-2">
                {!metricsResp.reachable && (
                  <StatusBanner
                    role="alert"
                    aria-live="polite"
                    tone="rose"
                    icon={<AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        เชื่อมต่อ <code className="font-mono">:8000/metrics</code> ไม่สำเร็จ ({metricsResp.error ?? "unreachable"}) — ตรวจสอบว่าเปิด Mock/vLLM pod แล้ว
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleFetchMetrics}
                        className="h-10 shrink-0 px-3 text-xs sm:h-8"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Retry Scrape
                      </Button>
                    </div>
                  </StatusBanner>
                )}
                <pre className="max-h-56 overflow-auto rounded-[var(--radius-container)] border border-border bg-[var(--code-bg)] p-3 font-mono text-[11px] text-foreground">
                  {JSON.stringify(metricsResp, null, 2)}
                </pre>
              </div>
            )}
          </TabsContent>

          {/* Tab 4: Live Python vs TS VRAM Parity */}
          <TabsContent value="parity" className="space-y-3 pt-2 text-xs">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-muted-foreground">
                เปรียบเทียบ TypeScript Engine กับ <code>vram_calculator.py</code> ตัวจริงแบบสดๆ
              </span>
              <Button
                type="button"
                size="sm"
                data-testid="bridge-run-parity"
                disabled={!bridgeConnected || runningParity}
                onClick={handleRunParity}
                className="h-10 w-full sm:h-8 sm:w-auto"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {runningParity ? "Verifying…" : "Verify Python Parity"}
              </Button>
            </div>

            {!bridgeConnected && (
              <StatusBanner tone="cyan" icon={<Plug className="h-3.5 w-3.5" aria-hidden="true" />}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>เชื่อมต่อ Bridge ก่อนตรวจสอบความตรงกันระหว่าง TypeScript และ Python</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={connecting}
                    onClick={handleConnect}
                    className="h-10 shrink-0 px-3 text-xs sm:h-8"
                  >
                    <RefreshCw className={`h-3 w-3 ${connecting ? "animate-spin" : ""}`} aria-hidden="true" />
                    {connecting ? "Connecting…" : "Connect Bridge"}
                  </Button>
                </div>
              </StatusBanner>
            )}

            {parityError && (
              <StatusBanner
                role="alert"
                aria-live="polite"
                tone="rose"
                icon={<AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{parityError}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!bridgeConnected || runningParity}
                    onClick={handleRunParity}
                    className="h-10 shrink-0 px-3 text-xs sm:h-8"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    Retry
                  </Button>
                </div>
              </StatusBanner>
            )}

            {bridgeConnected && !parityRows && !parityError && (
              <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-2.5 text-[11px] text-muted-foreground">
                กด <strong>Verify Python Parity</strong> เพื่อตรวจ 4 เวกเตอร์อ้างอิงเทียบกับ{" "}
                <code className="font-mono">vram_calculator.py</code>
              </div>
            )}

            {parityRows && (
              <div data-testid="bridge-parity-result" className="space-y-2">
                {parityRows.map((row) => {
                  const exactMatch =
                    row.diffGib === 0 && row.tsFits === row.pyFits && row.tsMaxC === row.pyMaxC;
                  return (
                    <StatusBanner
                      key={row.label}
                      tone={exactMatch ? "emerald" : "amber"}
                      icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-foreground">{row.label}</span>
                        <span className="font-mono font-bold tabular-nums">
                          TS {row.tsTotalGib} GiB vs Python {row.pyTotalGib} GiB ·{" "}
                          {exactMatch
                            ? `EXACT MATCH (0.00 GiB diff, Max C=${row.tsMaxC})`
                            : `DIFF ${row.diffGib} GiB`}
                        </span>
                      </div>
                    </StatusBanner>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
