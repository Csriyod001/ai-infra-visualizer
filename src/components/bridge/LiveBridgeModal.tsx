import { useEffect, useRef, useState } from "react";
import { Activity, Check, Copy, Play, Plug, RefreshCw, Server, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  tsTotalGb: number;
  pyTotalGb: number;
  tsFits: boolean;
  pyFits: boolean;
  diffGb: number;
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
  const [copiedCmd, setCopiedCmd] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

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
        gpu_vram_gb: 24,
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
        gpu_vram_gb: 24,
        gpu_memory_utilization: 0.92,
        num_replicas: 1,
        enforce_eager: false,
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
          gpuVramGb: v.gpu_vram_gb,
          gpuMemoryUtilization: v.gpu_memory_utilization,
          numReplicas: v.num_replicas,
          enforceEager: v.enforce_eager,
        });
        const py = await runPythonVramParity(bridgeUrl, v);
        rows.push({
          label: v.label,
          tsTotalGb: ts.totalVramGb,
          pyTotalGb: py.total_vram_gb,
          tsFits: ts.fitsGpu,
          pyFits: py.fits_gpu,
          diffGb: Math.abs(Number((ts.totalVramGb - py.total_vram_gb).toFixed(2))),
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
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <Plug className="h-4 w-4 text-primary" aria-hidden="true" />
            <DialogTitle className="text-base">Optional Local FastAPI Live Bridge</DialogTitle>
            <Badge
              variant="outline"
              data-testid="bridge-status-badge"
              className={
                bridgeConnected
                  ? "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-bold"
                  : "border-[var(--tone-cyan-border)] bg-[var(--tone-cyan-bg)] text-[var(--tone-cyan)] font-semibold"
              }
            >
              {bridgeConnected ? "Bridge Live" : "Standalone Mode"}
            </Badge>
          </div>
          <DialogDescription className="text-xs">
            เชื่อมต่อแบบทางเลือกกับ Local Python Labs &amp; Live vLLM V1 `/metrics` (Read-only SSOT)
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="status" className="w-full">
          <TabsList className="grid w-full grid-cols-4 text-xs">
            <TabsTrigger value="status">Status &amp; Ports</TabsTrigger>
            <TabsTrigger value="labs">Python Labs</TabsTrigger>
            <TabsTrigger value="metrics">V1 /metrics</TabsTrigger>
            <TabsTrigger value="parity">VRAM Parity</TabsTrigger>
          </TabsList>

          {/* Tab 1: Status & Canonical Ports */}
          <TabsContent value="status" className="space-y-3 pt-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="bridge-url-input" className="sr-only">
                Local Bridge URL
              </label>
              <input
                id="bridge-url-input"
                type="url"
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
                className="min-w-0 flex-1 rounded-md border border-border bg-secondary px-3 py-1.5 font-mono text-xs text-foreground"
              />
              <Button
                type="button"
                size="sm"
                data-testid="bridge-connect-btn"
                onClick={handleConnect}
                disabled={connecting}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${connecting ? "animate-spin" : ""}`} aria-hidden="true" />
                {connecting ? "Connecting..." : bridgeConnected ? "Refresh" : "Connect Bridge"}
              </Button>
            </div>

            {connectError && (
              <div className="rounded-lg border border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] p-2.5 text-[11px] text-[var(--tone-amber)]">
                {connectError}
              </div>
            )}

            <Card className="gap-2 py-3">
              <CardHeader className="flex flex-row items-center justify-between px-4 py-0">
                <CardTitle className="text-xs font-semibold">วิธีเปิดใช้งาน Local Bridge (Optional)</CardTitle>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={async () => {
                    try {
                      await navigator.clipboard?.writeText("pnpm bridge:dev");
                      setCopiedCmd(true);
                      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
                      copyTimerRef.current = window.setTimeout(() => setCopiedCmd(false), 1500);
                    } catch {
                      // ignore clipboard restrictions
                    }
                  }}
                >
                  {copiedCmd ? <Check className="h-3 w-3 text-[var(--tone-emerald)]" /> : <Copy className="h-3 w-3" />}
                  {copiedCmd ? "Copied" : "Copy"}
                </Button>
              </CardHeader>
              <CardContent className="px-4 py-0">
                <pre className="rounded-md border border-border bg-[var(--code-bg)] p-2 font-mono text-[11px] text-foreground">
                  <code>pnpm bridge:dev</code>
                </pre>
                {health && (
                  <p className="mt-2 text-[11px] text-[var(--tone-emerald)]">
                    Python {health.python_version} · Read-only SSOT: {String(health.handbook_read_only)}
                  </p>
                )}
              </CardContent>
            </Card>

            {services.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {services.map((svc) => (
                  <div
                    key={svc.id}
                    className="flex items-center justify-between rounded-lg border border-border bg-secondary/50 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <Server className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                      <span className="font-medium">{svc.name}</span>
                      <code className="font-mono text-[10px] text-muted-foreground">:{svc.port}</code>
                    </div>
                    <Badge
                      variant="outline"
                      className={
                        svc.reachable
                          ? "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] text-[10px]"
                          : "text-[10px] text-muted-foreground"
                      }
                    >
                      {svc.reachable ? "UP" : "OFFLINE"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Tab 2: Allowlisted Python Labs */}
          <TabsContent value="labs" className="space-y-3 pt-2 text-xs">
            {!bridgeConnected ? (
              <div className="rounded-lg border border-border bg-secondary/50 p-4 text-center text-muted-foreground">
                กรุณากด <b>Connect Bridge</b> ในแท็บ Status ก่อนรัน Python Labs
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {labs.map((lab) => (
                    <div
                      key={lab.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/50 p-2.5"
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
                        size="xs"
                        data-testid={`bridge-run-${lab.id}`}
                        disabled={runningLab !== null}
                        onClick={() => handleRunLab(lab.id)}
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        {runningLab === lab.id ? "Running..." : "Run"}
                      </Button>
                    </div>
                  ))}
                </div>

                {labResult && (
                  <div
                    data-testid="bridge-lab-output"
                    className="space-y-1.5 rounded-lg border border-border bg-[var(--code-bg)] p-3"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="font-bold text-foreground">Lab: {labResult.lab_id}</span>
                      <span
                        className={
                          labResult.exit_code === 0
                            ? "font-bold text-[var(--tone-emerald)]"
                            : "font-bold text-[var(--tone-rose)]"
                        }
                      >
                        Exit {labResult.exit_code} · {labResult.duration_ms} ms
                      </span>
                    </div>
                    <pre className="max-h-56 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-foreground">
                      {labResult.stdout || labResult.stderr}
                    </pre>
                  </div>
                )}
              </>
            )}
          </TabsContent>

          {/* Tab 3: Live vLLM V1 /metrics */}
          <TabsContent value="metrics" className="space-y-3 pt-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Scrape `http://127.0.0.1:8000/metrics` (vLLM V1)</span>
              <Button type="button" size="xs" disabled={!bridgeConnected} onClick={handleFetchMetrics}>
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                Scrape V1 /metrics
              </Button>
            </div>
            <div className="rounded-lg border border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] p-2 text-[11px] font-medium text-[var(--tone-amber)]">
              SPEC Guardrail #10: ตัวเลขจาก Mock Pod (boot 8–10s, failover ~60ms) ห้ามนำไปอ้างเป็น Production GPU SLA
            </div>
            {metricsResp && (
              <pre className="max-h-56 overflow-auto rounded-lg border border-border bg-[var(--code-bg)] p-3 font-mono text-[11px] text-foreground">
                {JSON.stringify(metricsResp, null, 2)}
              </pre>
            )}
          </TabsContent>

          {/* Tab 4: Live Python vs TS VRAM Parity */}
          <TabsContent value="parity" className="space-y-3 pt-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">
                เปรียบเทียบ TypeScript Engine กับ <code>vram_calculator.py</code> ตัวจริงแบบสดๆ
              </span>
              <Button
                type="button"
                size="xs"
                data-testid="bridge-run-parity"
                disabled={!bridgeConnected || runningParity}
                onClick={handleRunParity}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {runningParity ? "Verifying..." : "Verify Python Parity"}
              </Button>
            </div>

            {parityError && (
              <div className="rounded-lg border border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] p-2.5 text-[11px] text-[var(--tone-rose)]">
                {parityError}
              </div>
            )}

            {parityRows && (
              <div data-testid="bridge-parity-result" className="space-y-2">
                {parityRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] p-2.5 text-[11px] tabular-nums"
                  >
                    <span className="font-semibold text-foreground">{row.label}</span>
                    <span className="font-mono font-bold text-[var(--tone-emerald)]">
                      TS {row.tsTotalGb} GB vs Python {row.pyTotalGb} GB ·{" "}
                      {row.diffGb === 0 && row.tsFits === row.pyFits ? "EXACT MATCH (0.00 GB diff)" : `DIFF ${row.diffGb} GB`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
