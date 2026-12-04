import { useEffect, useState } from "react";
import { ArrowRight, Code2, FileCode2, Info, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StatusBanner } from "@/components/ui/status-banner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DEFAULT_BRIDGE_URL,
  fetchHandbookFile,
  type BridgeHandbookFileResponse,
} from "@/lib/bridgeClient";
import { useHandbookStore } from "@/store/useHandbookStore";
import { useSimulationStore } from "@/store/useSimulationStore";
import type {
  PacketStatus,
  SimulationSession,
  TopoNodeMeta,
  TraceEvent,
  TracePlane,
} from "@/engine/traceSchema";

const STATUS_TONE: Record<PacketStatus, "emerald" | "cyan" | "amber" | "rose"> = {
  ok: "emerald",
  cached: "cyan",
  shed_429: "amber",
  dropped: "rose",
  failover: "amber",
  error: "rose",
  scaling: "cyan",
};

const PLANE_TONE: Record<TracePlane, "cyan" | "emerald" | "amber" | "neutral"> = {
  data: "cyan",
  control: "amber",
  security: "emerald",
  telemetry: "neutral",
};

const DEFAULT_GUARDRAIL_10 =
  "SPEC Guardrail #10: ตัวเลขบน Workbench เป็น Simulated / Mock Telemetry เพื่อการเรียนรู้ ไม่ใช่ SLA ของ Production Cloud GPU (L4 PVC boot ~35-75s, failover ~3.0-3.5s)";

function formatPduValue(val: Record<string, unknown> | string): string {
  if (typeof val === "string") return val;
  return JSON.stringify(val, null, 2);
}

interface TraceInspectorDockProps {
  session: SimulationSession;
  activeEvent: TraceEvent | null;
  planeVisible: boolean;
  selectedNodeId: string;
  selectedNode: TopoNodeMeta | null;
  onSeekStep: (step: number) => void;
}

export function TraceInspectorDock({
  session,
  activeEvent,
  planeVisible,
  selectedNodeId,
  selectedNode,
  onSeekStep,
}: TraceInspectorDockProps) {
  const [inspectorTab, setInspectorTab] = useState<"details" | "xray">("details");
  const [xrayFile, setXrayFile] = useState<BridgeHandbookFileResponse | null>(null);
  const [xrayLoading, setXrayLoading] = useState(false);
  const [xrayError, setXrayError] = useState<string | null>(null);

  const workbenchMode = useSimulationStore((s) => s.workbenchMode);
  const bridgeConnected = useHandbookStore((s) => s.bridgeConnected);

  const canFetchXray = workbenchMode !== "offline" || bridgeConnected;
  const codeRefFile = activeEvent?.codeRef?.file;
  const codeRefSymbol = activeEvent?.codeRef?.symbol;
  const codeRefLineHint = activeEvent?.codeRef?.lineHint;

  useEffect(() => {
    if (inspectorTab !== "xray" || !canFetchXray || !codeRefFile) {
      return;
    }
    let cancelled = false;
    setXrayLoading(true);
    setXrayError(null);

    fetchHandbookFile(DEFAULT_BRIDGE_URL, codeRefFile, codeRefSymbol, codeRefLineHint)
      .then((res) => {
        if (cancelled) return;
        setXrayFile(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setXrayFile(null);
        setXrayError(err instanceof Error ? err.message : "Failed to load handbook source");
      })
      .finally(() => {
        if (!cancelled) setXrayLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [inspectorTab, canFetchXray, codeRefFile, codeRefSymbol, codeRefLineHint]);

  const nodeEvents = session.events.filter(
    (ev) => ev.fromNode === selectedNodeId || ev.toNode === selectedNodeId,
  );

  return (
    <div className="divide-y divide-border border-t border-border bg-secondary/30 text-xs">
      {/* Inspector / Code X-Ray Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-secondary/50 px-3 py-2">
        <Tabs
          value={inspectorTab}
          onValueChange={(v) => setInspectorTab(v as "details" | "xray")}
          className="w-full sm:w-auto"
        >
          <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto">
            <TabsTrigger
              value="details"
              data-testid="inspector-tab-details"
              className="min-h-10 gap-1.5 px-3 text-xs sm:min-h-8 sm:text-[11px]"
            >
              <Info className="h-3 w-3" aria-hidden="true" />
              Inspector
            </TabsTrigger>
            <TabsTrigger
              value="xray"
              data-testid="inspector-tab-xray"
              className="min-h-10 gap-1.5 px-3 text-xs sm:min-h-8 sm:text-[11px]"
            >
              <Code2 className="h-3 w-3" aria-hidden="true" />
              Code X-Ray
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {codeRefFile && (
          <span className="truncate font-mono text-[10px] text-muted-foreground">
            {codeRefFile}
            {codeRefSymbol ? ` · ${codeRefSymbol}` : ""}
          </span>
        )}
      </div>

      {inspectorTab === "xray" ? (
        <div className="space-y-2.5 p-3">
          {!codeRefFile ? (
            <StatusBanner tone="cyan" className="py-1.5 text-[11px]">
              Hop ปัจจุบันไม่มีข้อมูล codeRef สำหรับแสดง Code X-Ray
            </StatusBanner>
          ) : !canFetchXray ? (
            <StatusBanner
              tone="amber"
              data-testid="code-xray-offline-notice"
              icon={<FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />}
              className="py-2 text-[11px]"
            >
              <b>Code X-Ray (Read-Only SSOT):</b> เชื่อมต่อ FastAPI Bridge (เปลี่ยนเป็นโหมด{" "}
              <span className="font-mono">Run Python Lab</span> หรือเชื่อมต่อในหน้าต่าง Bridge) เพื่อเปิดดูและไฮไลต์โค้ดจริงจาก{" "}
              <span className="font-mono">{codeRefFile}</span>
            </StatusBanner>
          ) : xrayLoading ? (
            <div
              role="status"
              aria-live="polite"
              className="rounded-[var(--radius-control)] border border-border bg-[var(--code-bg)] px-3 py-6 text-center font-mono text-[11px] text-muted-foreground"
            >
              Loading {codeRefFile}…
            </div>
          ) : xrayError ? (
            <StatusBanner role="alert" tone="rose" className="py-1.5 text-[11px]">
              ไม่สามารถโหลดไฟล์จาก Bridge ได้ ({xrayError})
            </StatusBanner>
          ) : xrayFile ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-semibold text-foreground">
                  {xrayFile.path}
                </span>
                <div className="flex items-center gap-1.5">
                  <Badge tone="neutral" className="font-mono text-[10px]">
                    {xrayFile.language}
                  </Badge>
                  {xrayFile.highlightStart && (
                    <Badge tone="cyan" className="font-mono text-[10px] tabular-nums">
                      L{xrayFile.highlightStart}
                      {xrayFile.highlightEnd && xrayFile.highlightEnd !== xrayFile.highlightStart
                        ? `-L${xrayFile.highlightEnd}`
                        : ""}
                    </Badge>
                  )}
                </div>
              </div>
              <div
                data-testid="code-xray-viewer"
                className="max-h-72 overflow-auto rounded-[var(--radius-control)] border border-border bg-[var(--code-bg)] py-1.5 font-mono text-[11px] leading-relaxed"
              >
                {xrayFile.lines.map((line) => {
                  const isHighlighted =
                    xrayFile.highlightStart !== null &&
                    xrayFile.highlightEnd !== null &&
                    line.num >= xrayFile.highlightStart &&
                    line.num <= xrayFile.highlightEnd;
                  return (
                    <div
                      key={line.num}
                      data-highlighted={isHighlighted ? "true" : undefined}
                      className={`flex gap-3 px-2.5 ${
                        isHighlighted
                          ? "border-l-2 border-[var(--tone-cyan)] bg-surface-active text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      <span className="w-8 shrink-0 select-none text-right tabular-nums opacity-60">
                        {line.num}
                      </span>
                      <span className="whitespace-pre text-foreground">{line.text || " "}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <>
      {/* 1. Active Step Narration + CodeRef + SPEC Guardrail #10 */}
      {activeEvent && (
        <div className="space-y-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={PLANE_TONE[activeEvent.plane]} className="font-mono text-[10px] uppercase">
                {activeEvent.plane}
              </Badge>
              <Badge tone={STATUS_TONE[activeEvent.status]} className="font-mono text-[10px] uppercase">
                {activeEvent.status}
              </Badge>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-foreground">
                <span>{activeEvent.fromNode}</span>
                <ArrowRight className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                <span>{activeEvent.toNode}</span>
              </span>
            </div>

            {activeEvent.codeRef && (
              <span
                data-testid="trace-coderef"
                title={activeEvent.codeRef.file}
                className="inline-flex max-w-full items-center gap-1 truncate rounded-[var(--radius-control)] border border-border bg-[var(--code-bg)] px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
              >
                <FileCode2 className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">{activeEvent.codeRef.file}</span>
              </span>
            )}
          </div>

          {!planeVisible && (
            <StatusBanner tone="amber" className="py-1.5 text-[11px]">
              Plane <b>{activeEvent.plane}</b> ถูกปิดการแสดงผลบนกราฟอยู่ (เปิดได้ที่ Plane Filter ด้านบน)
            </StatusBanner>
          )}

          <p
            data-testid="trace-narration"
            className="text-xs leading-relaxed font-medium text-foreground"
          >
            {activeEvent.narrationTh}
          </p>

          <StatusBanner
            tone="amber"
            data-testid="spec-guardrail-10-banner"
            icon={<Info className="h-3.5 w-3.5" aria-hidden="true" />}
            className="py-1.5 text-[11px]"
          >
            {session.modeNote ?? DEFAULT_GUARDRAIL_10}
          </StatusBanner>
        </div>
      )}

      {/* 2. PDU Before / After Diff */}
      {activeEvent?.pdu && (
        <div data-testid="pdu-diff-panel" className="space-y-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold text-foreground">
              PDU Inspector · {activeEvent.pdu.protocol ?? activeEvent.packetId}
            </span>
            {activeEvent.pdu.changedKeys && activeEvent.pdu.changedKeys.length > 0 && (
              <span className="font-mono text-[10px] text-[var(--tone-cyan)]">
                changed: {activeEvent.pdu.changedKeys.join(", ")}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="min-w-0 rounded-[var(--radius-control)] border border-border bg-[var(--code-bg)] p-2">
              <div className="mb-1 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                Before
              </div>
              <pre className="overflow-x-auto font-mono text-[11px] leading-snug text-foreground">
                <code>{formatPduValue(activeEvent.pdu.before)}</code>
              </pre>
            </div>
            <div className="min-w-0 rounded-[var(--radius-control)] border border-[var(--tone-cyan-border)] bg-[var(--code-bg)] p-2">
              <div className="mb-1 font-mono text-[10px] font-semibold uppercase text-[var(--tone-cyan)]">
                After
              </div>
              <pre className="overflow-x-auto font-mono text-[11px] leading-snug text-foreground">
                <code>{formatPduValue(activeEvent.pdu.after)}</code>
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* 3. Selected Node Drill-Down: Telemetry, Specs, Guardrail & Timeline */}
      {selectedNode && (
        <div data-testid="topo-node-inspector" className="space-y-2.5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 font-bold text-foreground">
              <span>{selectedNode.label}</span>
              {selectedNode.port && (
                <Badge tone={selectedNode.tone} className="font-mono text-[10px]">
                  {selectedNode.port}
                </Badge>
              )}
              {selectedNode.metrics?.health && (
                <Badge
                  tone={
                    selectedNode.metrics.health === "healthy"
                      ? "emerald"
                      : selectedNode.metrics.health === "critical"
                        ? "rose"
                        : selectedNode.metrics.health === "scaling"
                          ? "cyan"
                          : "amber"
                  }
                  className="font-mono text-[10px] uppercase"
                >
                  {selectedNode.metrics.health}
                </Badge>
              )}
              {selectedNode.metrics?.kvPct !== undefined && (
                <Badge tone="neutral" className="font-mono text-[10px] tabular-nums">
                  KV {selectedNode.metrics.kvPct}%
                </Badge>
              )}
              {selectedNode.metrics?.queueDepth !== undefined && (
                <Badge tone="neutral" className="font-mono text-[10px] tabular-nums">
                  Q {selectedNode.metrics.queueDepth}
                </Badge>
              )}
              {selectedNode.metrics?.latencyMs !== undefined && (
                <Badge tone="neutral" className="font-mono text-[10px] tabular-nums">
                  {selectedNode.metrics.latencyMs}ms
                </Badge>
              )}
            </div>
            <span className="text-[11px] text-muted-foreground">{selectedNode.role}</span>
          </div>

          {selectedNode.specs && Object.keys(selectedNode.specs).length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {Object.entries(selectedNode.specs).map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-card px-2 py-1 font-mono text-[10px]"
                >
                  <span className="text-muted-foreground">{k}</span>
                  <span className="truncate font-semibold text-foreground">{v}</span>
                </div>
              ))}
            </div>
          )}

          <StatusBanner
            tone="emerald"
            icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
            className="py-1.5 text-[11px]"
          >
            <b>Guardrail:</b> {selectedNode.guardrail}
          </StatusBanner>

          {nodeEvents.length > 0 && (
            <div data-testid="node-drilldown-timeline" className="space-y-1">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Node Drill-Down Timeline ({nodeEvents.length} events)
              </div>
              <div className="divide-y divide-border overflow-hidden rounded-[var(--radius-control)] border border-border bg-card">
                {nodeEvents.map((ev) => {
                  const isCurrent = activeEvent?.step === ev.step;
                  return (
                    <button
                      key={`${ev.step}-${ev.packetId}`}
                      type="button"
                      data-testid={`drilldown-step-${ev.step}`}
                      onClick={() => onSeekStep(ev.step)}
                      className={`flex min-h-10 w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors sm:min-h-9 ${
                        isCurrent ? "bg-surface-active" : "hover:bg-secondary/60"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 font-mono text-[10px] font-bold tabular-nums text-primary">
                          Step {ev.step + 1}
                        </span>
                        <span className="truncate font-mono text-[11px] font-medium text-foreground">
                          {ev.label}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                        {ev.fromNode} → {ev.toNode} · {ev.tMs}ms
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
}
