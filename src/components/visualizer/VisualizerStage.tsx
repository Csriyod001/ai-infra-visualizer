import { useEffect, useState } from "react";
import { Background, Controls, ReactFlow, type Node } from "@xyflow/react";
import { Activity, Check, Copy, Layers, Network, Terminal } from "lucide-react";
import { getChapterById } from "@/lib/ssot";
import { useHandbookStore } from "@/store/useHandbookStore";
import { MODULE_TOPOLOGIES, type TopoNodeMeta } from "./moduleTopologies";
import { M0RamBudgetSim } from "@/components/simulators/M0RamBudgetSim";
import { M1BoundedQueueSim } from "@/components/simulators/M1BoundedQueueSim";
import { M2GpuLifecycleSim } from "@/components/simulators/M2GpuLifecycleSim";
import { M3PagedAttentionSim } from "@/components/simulators/M3PagedAttentionSim";
import { M4GatewaySim } from "@/components/simulators/M4GatewaySim";
import { M5ObservabilitySim } from "@/components/simulators/M5ObservabilitySim";
import { M6SiamShieldSim } from "@/components/simulators/M6SiamShieldSim";

function renderModuleSimulator(id: string) {
  switch (id) {
    case "m0":
      return <M0RamBudgetSim />;
    case "m1":
      return <M1BoundedQueueSim />;
    case "m2":
      return <M2GpuLifecycleSim />;
    case "m3":
      return <M3PagedAttentionSim />;
    case "m4":
      return <M4GatewaySim />;
    case "m5":
      return <M5ObservabilitySim />;
    case "m6":
      return <M6SiamShieldSim />;
    default:
      return <M0RamBudgetSim />;
  }
}

export function VisualizerStage() {
  const activeChapterId = useHandbookStore((s) => s.activeChapterId);
  const activeSectionId = useHandbookStore((s) => s.activeSectionId);

  const chapter = getChapterById(activeChapterId);
  const topo = MODULE_TOPOLOGIES[chapter.id] ?? MODULE_TOPOLOGIES.m0;

  const [stageTab, setStageTab] = useState<"simulator" | "topology">("simulator");
  const [selectedNode, setSelectedNode] = useState<TopoNodeMeta | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSelectedNode(topo.nodes[0]?.data ?? null);
  }, [chapter.id, topo.nodes]);

  const handleCopyVerify = async () => {
    try {
      await navigator.clipboard.writeText(chapter.verifyCmd);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <section className="flex h-full w-full flex-col overflow-y-auto bg-[var(--bg)] p-4 space-y-4">
      {/* Module Telemetry Header */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-sky-500/30 bg-sky-500/15 px-2.5 py-0.5 text-xs font-bold text-sky-400">
              {chapter.code} · {chapter.weeks}
            </span>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-400">
              {chapter.gate}
            </span>
          </div>
          <span
            data-testid="synced-section-badge"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted)]"
          >
            <Layers className="h-3 w-3 text-[var(--primary)]" />
            {activeSectionId ?? "overview"}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--fg)]">{chapter.simulatorName}</h2>
            <p className="text-xs text-[var(--muted)]">{chapter.simulatorGoal}</p>
          </div>
          <div className="inline-flex shrink-0 rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-0.5 text-xs">
            <button
              type="button"
              data-testid="stage-tab-simulator"
              onClick={() => setStageTab("simulator")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold ${
                stageTab === "simulator" ? "bg-[var(--primary)] text-slate-950" : "text-[var(--muted)]"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              Simulator
            </button>
            <button
              type="button"
              data-testid="stage-tab-topology"
              onClick={() => setStageTab("topology")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold ${
                stageTab === "topology" ? "bg-[var(--primary)] text-slate-950" : "text-[var(--muted)]"
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              Topology
            </button>
          </div>
        </div>
      </div>

      {stageTab === "simulator" ? (
        renderModuleSimulator(chapter.id)
      ) : (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--elevated)] px-3.5 py-2 text-xs">
            <span className="font-semibold text-[var(--fg)]">Interactive System Topology ({chapter.code})</span>
            <span className="text-[11px] text-[var(--muted)]">คลิก Node เพื่อดูรายละเอียด &amp; Guardrail</span>
          </div>
          <div style={{ height: 280 }}>
            <ReactFlow<Node<TopoNodeMeta>>
              key={chapter.id}
              nodes={topo.nodes}
              edges={topo.edges}
              fitView
              nodesDraggable={false}
              onNodeClick={(_e, node) => setSelectedNode(node.data)}
              proOptions={{ hideAttribution: true }}
            >
              <Background />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
          {selectedNode && (
            <div className="border-t border-[var(--border)] bg-[var(--elevated)]/60 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--fg)]">
                  {selectedNode.label}{" "}
                  {selectedNode.port ? <code className="font-mono text-[var(--primary)]">{selectedNode.port}</code> : null}
                </span>
                <span className="text-[11px] text-[var(--muted)]">{selectedNode.role}</span>
              </div>
              <div className="text-[11px] text-emerald-400">
                <b>Guardrail:</b> {selectedNode.guardrail}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Canonical Verify Command */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fg)]">
            <Terminal className="h-3.5 w-3.5 text-[var(--primary)]" />
            Lab Verification ({chapter.labDir})
          </span>
          <button
            type="button"
            onClick={handleCopyVerify}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--elevated)] px-2 py-1 text-xs text-[var(--fg)] hover:border-[var(--primary)]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <pre className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2.5 font-mono text-xs text-[var(--fg)]">
          <code>{chapter.verifyCmd}</code>
        </pre>
      </div>
    </section>
  );
}
