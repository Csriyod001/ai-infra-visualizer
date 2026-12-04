import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Cpu, Plug, Radio, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBanner } from "@/components/ui/status-banner";
import {
  DEFAULT_BRIDGE_URL,
  runLiveProbeRequest,
  runPythonTrace,
} from "@/lib/bridgeClient";
import {
  buildChapterTraceSession,
  getChapterScenarios,
  hasChapterTrace,
} from "@/engine/traceRegistry";
import {
  materializeGraphStateAtStep,
  type NodeHealth,
  type NodeTone,
  type TopoNodeMeta,
} from "@/engine/traceSchema";
import { useHandbookStore } from "@/store/useHandbookStore";
import { useSimulationStore, type PlaybackSpeed } from "@/store/useSimulationStore";
import { PacketEdge, type PacketEdgeData } from "./PacketEdge";
import { TraceConfigSandbox } from "./TraceConfigSandbox";
import { TraceInspectorDock } from "./TraceInspectorDock";
import { TracePlaybackBar } from "./TracePlaybackBar";
import type { ModuleTopology } from "./moduleTopologies";

const TONE_BORDER: Record<NodeTone, string> = {
  cyan: "var(--tone-cyan-border)",
  emerald: "var(--tone-emerald-border)",
  amber: "var(--tone-amber-border)",
  rose: "var(--tone-rose-border)",
};

const TONE_TEXT: Record<NodeTone, string> = {
  cyan: "var(--tone-cyan)",
  emerald: "var(--tone-emerald)",
  amber: "var(--tone-amber)",
  rose: "var(--tone-rose)",
};

const HEALTH_COLOR: Record<NodeHealth, string> = {
  healthy: "var(--tone-emerald)",
  degraded: "var(--tone-amber)",
  critical: "var(--tone-rose)",
  scaling: "var(--tone-cyan)",
};

const SPEEDS: PlaybackSpeed[] = [0.5, 1, 2];
const PYTHON_BRIDGE_MODULES = new Set(["m1", "m4", "m5", "m6"]);

const TopoNode = memo(function TopoNode({ id, data, selected }: NodeProps<Node<TopoNodeMeta>>) {
  const m = data.metrics;
  const isStepActive = !!m?.active;
  const kvPct = m?.kvPct;
  const queueDepth = m?.queueDepth;
  const health = m?.health;
  const kvTone =
    kvPct !== undefined && kvPct >= 85
      ? "var(--tone-rose)"
      : kvPct !== undefined && kvPct >= 70
        ? "var(--tone-amber)"
        : "var(--tone-emerald)";

  return (
    <div
      data-testid={`topo-node-${id}`}
      className={`relative min-w-[148px] rounded-[var(--radius-control)] border px-3 py-2 text-center transition-colors duration-150 ease-[var(--ease-out)] ${
        selected ? "bg-surface-active" : "bg-card"
      }`}
      style={{
        borderColor: selected || isStepActive ? TONE_TEXT[data.tone] : TONE_BORDER[data.tone],
      }}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-[2px] rounded-[calc(var(--radius-control)+1px)] border-2 transition-opacity duration-150 ease-[var(--ease-out)] ${
          selected || isStepActive ? "opacity-100" : "opacity-0"
        }`}
        style={{ borderColor: TONE_TEXT[data.tone] }}
      />
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !bg-border" />

      <div className="flex items-center justify-center gap-1.5">
        {health && (
          <span
            aria-hidden="true"
            className="inline-block h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: HEALTH_COLOR[health] }}
          />
        )}
        <span className="text-xs font-semibold text-foreground">{data.label}</span>
        {data.isDynamic && (
          <span
            className="rounded-[var(--radius-control)] border px-1 py-0 font-mono text-[9px] font-bold"
            style={{
              borderColor: "var(--tone-cyan-border)",
              color: "var(--tone-cyan)",
              backgroundColor: "var(--tone-cyan-bg)",
            }}
          >
            NEW
          </span>
        )}
      </div>

      {data.port && (
        <div className="mt-0.5 font-mono text-[10px] font-semibold" style={{ color: TONE_TEXT[data.tone] }}>
          {data.port}
        </div>
      )}

      {(kvPct !== undefined || queueDepth !== undefined || m?.badgeText) && (
        <div className="mt-1.5 space-y-1 border-t border-border/70 pt-1 text-[10px]">
          {(kvPct !== undefined || queueDepth !== undefined) && (
            <div className="flex items-center justify-between gap-2 font-mono tabular-nums text-muted-foreground">
              {kvPct !== undefined && (
                <span style={{ color: kvTone }} className="font-semibold">
                  KV {kvPct}%
                </span>
              )}
              {queueDepth !== undefined && <span>Q {queueDepth}</span>}
            </div>
          )}
          {kvPct !== undefined && (
            <div className="h-1 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full w-full origin-left transition-transform duration-150 ease-[var(--ease-out)]"
                style={{
                  transform: `scaleX(${Math.min(1, Math.max(0, kvPct / 100))})`,
                  backgroundColor: kvTone,
                }}
              />
            </div>
          )}
          {m?.badgeText && (
            <div className="font-mono text-[9px] font-bold uppercase tracking-wide text-foreground">
              {m.badgeText}
            </div>
          )}
        </div>
      )}

      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !bg-border" />
    </div>
  );
});

const nodeTypes = { topo: TopoNode };
const edgeTypes = { packet: PacketEdge };

function AutoFitView({
  nodeCount,
  scenarioKey,
  reducedMotion,
  containerRef,
}: {
  nodeCount: number;
  scenarioKey: string;
  reducedMotion: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { fitView } = useReactFlow();
  const nodesInitialized = useNodesInitialized();

  useEffect(() => {
    if (!nodesInitialized) return;
    const id = requestAnimationFrame(() => {
      void fitView({ padding: 0.18, minZoom: 0.25, duration: reducedMotion ? 0 : 180 });
    });
    return () => cancelAnimationFrame(id);
  }, [fitView, nodeCount, scenarioKey, reducedMotion, nodesInitialized]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      void fitView({ padding: 0.18, minZoom: 0.25, duration: 0 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitView, containerRef]);

  return null;
}

interface TopologyCanvasProps {
  chapterId: string;
  chapterCode: string;
  topo: ModuleTopology;
}

export default function TopologyCanvas({ chapterId, chapterCode, topo }: TopologyCanvasProps) {
  const theme = useHandbookStore((s) => s.theme);
  const setBridgeOpen = useHandbookStore((s) => s.setBridgeOpen);
  const setBridgeConnected = useHandbookStore((s) => s.setBridgeConnected);
  const [reducedMotion, setReducedMotion] = useState(false);
  const flowContainerRef = useRef<HTMLDivElement | null>(null);

  const traceEnabled = hasChapterTrace(chapterId);
  const scenarios = useMemo(() => getChapterScenarios(chapterId), [chapterId]);

  const session = useSimulationStore((s) => s.session);
  const scenarioByChapter = useSimulationStore((s) => s.scenarioByChapter);
  const sandboxByChapter = useSimulationStore((s) => s.sandboxByChapter);
  const currentStep = useSimulationStore((s) => s.currentStep);
  const isPlaying = useSimulationStore((s) => s.isPlaying);
  const speed = useSimulationStore((s) => s.speed);
  const visiblePlanes = useSimulationStore((s) => s.visiblePlanes);
  const workbenchMode = useSimulationStore((s) => s.workbenchMode);
  const bridgeTraceStatus = useSimulationStore((s) => s.bridgeTraceStatus);
  const bridgeTraceError = useSimulationStore((s) => s.bridgeTraceError);
  const loadSession = useSimulationStore((s) => s.loadSession);
  const replaceSessionInPlace = useSimulationStore((s) => s.replaceSessionInPlace);
  const setChapterScenario = useSimulationStore((s) => s.setChapterScenario);
  const updateSandboxConfig = useSimulationStore((s) => s.updateSandboxConfig);
  const resetSandboxConfig = useSimulationStore((s) => s.resetSandboxConfig);
  const setBridgeTraceStatus = useSimulationStore((s) => s.setBridgeTraceStatus);
  const togglePlay = useSimulationStore((s) => s.togglePlay);
  const stepForward = useSimulationStore((s) => s.stepForward);
  const stepBack = useSimulationStore((s) => s.stepBack);
  const seekStep = useSimulationStore((s) => s.seekStep);
  const reset = useSimulationStore((s) => s.reset);
  const setSpeed = useSimulationStore((s) => s.setSpeed);
  const togglePlane = useSimulationStore((s) => s.togglePlane);

  const activeScenarioId = scenarioByChapter[chapterId] ?? scenarios[0]?.id ?? "";
  const sandboxConfig = useMemo(() => sandboxByChapter[chapterId] ?? {}, [sandboxByChapter, chapterId]);
  const [selectedNodeId, setSelectedNodeId] = useState<string>(topo.nodes[0]?.id ?? "");
  const [rerunNonce, setRerunNonce] = useState(0);

  // Live Cluster Tap controls
  const [liveTargetUrl, setLiveTargetUrl] = useState("http://127.0.0.1:8000/v1/chat/completions");
  const [liveMetricsUrl, setLiveMetricsUrl] = useState("http://127.0.0.1:8000/metrics");
  const [livePrompt, setLivePrompt] = useState("ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678");
  const [liveProbing, setLiveProbing] = useState(false);

  // Sync trace session depending on WorkbenchMode (Offline Sim | Run Python Lab | Live Cluster Tap)
  useEffect(() => {
    if (!traceEnabled) return;

    if (workbenchMode === "offline") {
      const sameChapterAndScenario =
        session?.chapterId === chapterId && session?.scenarioId === activeScenarioId;
      const built = buildChapterTraceSession(chapterId, activeScenarioId, sandboxConfig);
      if (!built) return;
      if (sameChapterAndScenario) {
        replaceSessionInPlace(built);
      } else {
        loadSession(built);
      }
      return;
    }

    if (workbenchMode === "live-tap") {
      // Keep current/offline baseline loaded until user clicks Send Live Probe
      if (session?.chapterId !== chapterId) {
        const built = buildChapterTraceSession(chapterId, activeScenarioId, sandboxConfig);
        if (built) loadSession(built);
      }
      return;
    }

    // workbenchMode === "python-bridge"
    if (!PYTHON_BRIDGE_MODULES.has(chapterId)) {
      const built = buildChapterTraceSession(chapterId, activeScenarioId, sandboxConfig);
      if (built) loadSession(built);
      setBridgeTraceStatus("idle", null);
      return;
    }

    let cancelled = false;
    setBridgeTraceStatus("loading", null);

    // Ensure offline fallback is present while loading if switching chapters
    if (session?.chapterId !== chapterId) {
      const fallback = buildChapterTraceSession(chapterId, activeScenarioId, sandboxConfig);
      if (fallback) loadSession(fallback);
    }

    runPythonTrace(DEFAULT_BRIDGE_URL, chapterId, activeScenarioId, sandboxConfig)
      .then((remoteSession) => {
        if (cancelled) return;
        loadSession(remoteSession);
        setBridgeTraceStatus("ready", null);
        setBridgeConnected(true);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "Unable to reach FastAPI Bridge (127.0.0.1:8787)";
        setBridgeTraceStatus("error", msg);
      });

    return () => {
      cancelled = true;
    };
  }, [
    traceEnabled,
    workbenchMode,
    chapterId,
    activeScenarioId,
    sandboxConfig,
    rerunNonce,
    session?.chapterId,
    session?.scenarioId,
    loadSession,
    replaceSessionInPlace,
    setBridgeTraceStatus,
    setBridgeConnected,
  ]);

  const handleSendLiveProbe = async () => {
    setLiveProbing(true);
    setBridgeTraceStatus("loading", null);
    try {
      const liveSession = await runLiveProbeRequest(DEFAULT_BRIDGE_URL, {
        target_url: liveTargetUrl,
        metrics_url: liveMetricsUrl,
        prompt: livePrompt,
        chapter_id: chapterId,
      });
      loadSession(liveSession);
      setBridgeTraceStatus("ready", null);
      setBridgeConnected(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Live probe failed";
      setBridgeTraceStatus("error", msg);
    } finally {
      setLiveProbing(false);
    }
  };

  // Reset selected node on chapter switch
  useEffect(() => {
    setSelectedNodeId(topo.nodes[0]?.id ?? "");
  }, [chapterId, topo.nodes]);

  // Respect prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  // Fixed-timestep rAF accumulator for trace playback
  useEffect(() => {
    if (!traceEnabled || !isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let accMs = 0;
    const stepIntervalMs = 1200 / speed;

    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTime);
      lastTime = now;
      accMs += dt;
      if (accMs >= stepIntervalMs) {
        accMs -= stepIntervalMs;
        stepForward();
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [traceEnabled, isPlaying, speed, stepForward]);

  const activeSession =
    traceEnabled && session?.chapterId === chapterId
      ? session
      : null;

  const materialized = useMemo(() => {
    if (!activeSession) {
      return {
        nodes: topo.nodes,
        edges: reducedMotion ? topo.edges.map((e) => ({ ...e, animated: false })) : topo.edges,
        activeEvent: null,
      };
    }

    const state = materializeGraphStateAtStep(
      topo.nodes,
      topo.edges,
      activeSession.events,
      currentStep,
    );
    const ev = state.activeEvent;
    const evPlaneVisible = ev ? !!visiblePlanes[ev.plane] : true;

    const styledEdges: Edge<PacketEdgeData>[] = state.edges.map((edge) => {
      const forwardMatch =
        ev && evPlaneVisible && edge.source === ev.fromNode && edge.target === ev.toNode;
      const reverseMatch =
        ev && evPlaneVisible && edge.source === ev.toNode && edge.target === ev.fromNode;
      const isMatch = !!(forwardMatch || reverseMatch);
      const isDashed = !!edge.style?.strokeDasharray || !!(edge.data as PacketEdgeData | undefined)?.dashed;

      return {
        ...edge,
        type: "packet",
        animated: false,
        data: {
          active: isMatch,
          reverse: !!reverseMatch,
          status: isMatch ? ev.status : undefined,
          label: isMatch ? ev.label : undefined,
          packetId: isMatch ? ev.packetId : undefined,
          stepKey: isMatch ? `${activeSession.scenarioId}-${ev.step}` : undefined,
          reducedMotion,
          dimmed: ev ? !evPlaneVisible : false,
          dashed: isDashed,
        },
      };
    });

    return {
      nodes: state.nodes,
      edges: styledEdges,
      activeEvent: ev,
    };
  }, [activeSession, topo.nodes, topo.edges, currentStep, visiblePlanes, reducedMotion]);

  const selectedNode = useMemo(() => {
    const found = materialized.nodes.find((n) => n.id === selectedNodeId);
    return found?.data ?? materialized.nodes[0]?.data ?? null;
  }, [materialized.nodes, selectedNodeId]);

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(speed);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    setSpeed(next);
  };

  return (
    <div className="overflow-hidden rounded-[var(--radius-container)] border border-border bg-background">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/60 px-3.5 py-2">
        <div className="text-xs font-semibold text-foreground">
          {traceEnabled
            ? `Packet Tracer Topology (${chapterCode})`
            : `Interactive System Topology (${chapterCode})`}
        </div>
        <span className="text-[11px] text-muted-foreground">
          คลิก Node เพื่อดูรายละเอียด &amp; Guardrail
        </span>
      </div>

      {traceEnabled && activeSession && (
        <>
          <TracePlaybackBar
            scenarios={scenarios}
            scenarioId={activeSession.scenarioId}
            onScenarioChange={(id) => setChapterScenario(chapterId, id)}
            currentStep={currentStep}
            totalSteps={activeSession.events.length}
            currentTimeMs={materialized.activeEvent?.tMs ?? 0}
            isPlaying={isPlaying}
            speed={speed}
            visiblePlanes={visiblePlanes}
            onTogglePlay={togglePlay}
            onStepBack={stepBack}
            onStepForward={stepForward}
            onReset={reset}
            onSeek={seekStep}
            onCycleSpeed={cycleSpeed}
            onTogglePlane={togglePlane}
          />
          <TraceConfigSandbox
            chapterId={chapterId}
            scenarioId={activeSession.scenarioId}
            config={sandboxConfig}
            prefixHashChain={activeSession.prefixHashChain}
            onChange={(patch) => updateSandboxConfig(chapterId, patch)}
            onReset={() => resetSandboxConfig(chapterId)}
          />

          {workbenchMode === "python-bridge" && (
            <div
              data-testid="python-bridge-bar"
              className="space-y-2 border-b border-border bg-secondary/40 px-3.5 py-2 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    tone={
                      !PYTHON_BRIDGE_MODULES.has(chapterId)
                        ? "neutral"
                        : bridgeTraceStatus === "ready"
                          ? "emerald"
                          : bridgeTraceStatus === "error"
                            ? "rose"
                            : "cyan"
                    }
                    data-testid="python-bridge-status-badge"
                    className="font-mono text-[10px]"
                  >
                    <Cpu className="h-3 w-3" aria-hidden="true" />
                    {!PYTHON_BRIDGE_MODULES.has(chapterId)
                      ? `${chapterCode} Offline Fallback (Lab Tracer: M1/M4/M5/M6)`
                      : bridgeTraceStatus === "loading"
                        ? "Running Python Lab…"
                        : bridgeTraceStatus === "ready"
                          ? "Python Lab Live (Read-Only SSOT)"
                          : "Bridge Disconnected"}
                  </Badge>
                </div>

                <div className="flex items-center gap-1.5">
                  {PYTHON_BRIDGE_MODULES.has(chapterId) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="bridge-trace-rerun-btn"
                      onClick={() => setRerunNonce((n) => n + 1)}
                      disabled={bridgeTraceStatus === "loading"}
                      className="h-10 px-2.5 text-[11px] sm:h-8"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Re-run Python Lab
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setBridgeOpen(true)}
                    className="h-10 px-2.5 text-[11px] sm:h-8"
                  >
                    <Plug className="h-3 w-3" aria-hidden="true" />
                    Bridge
                  </Button>
                </div>
              </div>

              {bridgeTraceError && (
                <StatusBanner tone="amber" className="py-1.5 text-[11px]">
                  เชื่อมต่อ FastAPI Bridge ไม่สำเร็จ ({bridgeTraceError}) — กำลังแสดง Offline Sim แทนชั่วคราว
                </StatusBanner>
              )}
            </div>
          )}

          {workbenchMode === "live-tap" && (
            <div
              data-testid="live-tap-bar"
              className="space-y-2 border-b border-border bg-secondary/40 px-3.5 py-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="cyan" className="font-mono text-[10px]">
                    <Radio className="h-3 w-3" aria-hidden="true" />
                    Live Cluster Tap (Loopback SSRF Guard)
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="live-tap-preset-4000"
                    onClick={() => {
                      setLiveTargetUrl("http://127.0.0.1:4000/v1/chat/completions");
                      setLiveMetricsUrl("http://127.0.0.1:8000/metrics");
                    }}
                    className="h-10 px-2 font-mono text-[10px] sm:h-7"
                  >
                    :4000 LiteLLM
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="live-tap-preset-8000"
                    onClick={() => {
                      setLiveTargetUrl("http://127.0.0.1:8000/v1/chat/completions");
                      setLiveMetricsUrl("http://127.0.0.1:8000/metrics");
                    }}
                    className="h-10 px-2 font-mono text-[10px] sm:h-7"
                  >
                    :8000 vLLM
                  </Button>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  data-testid="live-tap-probe-btn"
                  onClick={handleSendLiveProbe}
                  disabled={liveProbing}
                  className="h-10 px-2.5 text-[11px] font-semibold sm:h-8"
                >
                  <Send className="h-3 w-3" aria-hidden="true" />
                  {liveProbing ? "Probing…" : "Send Live Probe"}
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <Input
                  aria-label="Live target URL"
                  spellCheck={false}
                  value={liveTargetUrl}
                  onChange={(e) => setLiveTargetUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8000/v1/chat/completions"
                  className="h-10 font-mono text-[11px] sm:h-8"
                />
                <Input
                  aria-label="Live metrics URL"
                  spellCheck={false}
                  value={liveMetricsUrl}
                  onChange={(e) => setLiveMetricsUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8000/metrics"
                  className="h-10 font-mono text-[11px] sm:h-8"
                />
              </div>

              <Input
                aria-label="Live probe prompt"
                value={livePrompt}
                onChange={(e) => setLivePrompt(e.target.value)}
                placeholder="Prompt payload for live probe…"
                className="h-10 text-xs sm:h-8"
              />

              {bridgeTraceError && (
                <StatusBanner tone="rose" className="py-1.5 text-[11px]">
                  {bridgeTraceError} — ตรวจสอบว่าเปิด Bridge (127.0.0.1:8787) แล้ว
                </StatusBanner>
              )}
            </div>
          )}
        </>
      )}

      <div ref={flowContainerRef} style={{ height: traceEnabled ? 300 : 280 }}>
        <ReactFlow<Node<TopoNodeMeta>>
          key={`${chapterId}-${activeSession?.scenarioId ?? "static"}`}
          nodes={materialized.nodes}
          edges={materialized.edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          forceColorMode={theme}
          fitView
          minZoom={0.25}
          fitViewOptions={{ padding: 0.18, minZoom: 0.25 }}
          nodesDraggable={false}
          onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
          proOptions={{ hideAttribution: true }}
          ariaLabelConfig={{
            "node.a11yDescription.default":
              "System topology node. Click or press Enter to inspect guardrail.",
          }}
        >
          <AutoFitView
            nodeCount={materialized.nodes.length}
            scenarioKey={`${chapterId}-${activeSession?.scenarioId ?? "static"}`}
            reducedMotion={reducedMotion}
            containerRef={flowContainerRef}
          />
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>

      {traceEnabled && activeSession ? (
        <TraceInspectorDock
          session={activeSession}
          activeEvent={materialized.activeEvent}
          planeVisible={
            materialized.activeEvent ? !!visiblePlanes[materialized.activeEvent.plane] : true
          }
          selectedNodeId={selectedNodeId}
          selectedNode={selectedNode}
          onSeekStep={seekStep}
        />
      ) : (
        selectedNode && (
          <div className="space-y-2 border-t border-border bg-secondary/40 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-foreground">
                <span>{selectedNode.label}</span>
                {selectedNode.port && (
                  <Badge tone={selectedNode.tone} className="font-mono text-[10px]">
                    {selectedNode.port}
                  </Badge>
                )}
              </div>
              <span className="text-[11px] text-muted-foreground">{selectedNode.role}</span>
            </div>
            <StatusBanner
              tone="emerald"
              icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              className="py-1.5 text-[11px]"
            >
              <b>Guardrail:</b> {selectedNode.guardrail}
            </StatusBanner>
          </div>
        )
      )}
    </div>
  );
}
