import { useEffect, useState } from "react";
import { Background, Controls, ReactFlow, type Node } from "@xyflow/react";
import { Check, Copy, Layers, Sparkles, Terminal } from "lucide-react";
import { getChapterById } from "@/lib/ssot";
import { useHandbookStore } from "@/store/useHandbookStore";
import { MODULE_TOPOLOGIES, type TopoNodeMeta } from "./moduleTopologies";
import { VramQuickLab } from "./VramQuickLab";

export function VisualizerStage() {
  const activeChapterId = useHandbookStore((s) => s.activeChapterId);
  const activeSectionId = useHandbookStore((s) => s.activeSectionId);

  const chapter = getChapterById(activeChapterId);
  const topo = MODULE_TOPOLOGIES[chapter.id] ?? MODULE_TOPOLOGIES.m0;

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

        <div>
          <h2 className="text-sm font-bold text-[var(--fg)]">{chapter.simulatorName}</h2>
          <p className="text-xs text-[var(--muted)]">{chapter.subtitle}</p>
        </div>
      </div>

      {/* Interactive React Flow Topology */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--elevated)] px-3.5 py-2 text-xs">
          <span className="font-semibold text-[var(--fg)]">Interactive System Topology ({chapter.code})</span>
          <span className="text-[11px] text-[var(--muted)]">คลิก Node เพื่อดูรายละเอียด &amp; Guardrail</span>
        </div>
        <div style={{ height: 240 }}>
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
                {selectedNode.label} {selectedNode.port ? <code className="font-mono text-[var(--primary)]">{selectedNode.port}</code> : null}
              </span>
              <span className="text-[11px] text-[var(--muted)]">{selectedNode.role}</span>
            </div>
            <div className="text-[11px] text-emerald-400">
              <b>Guardrail:</b> {selectedNode.guardrail}
            </div>
          </div>
        )}
      </div>

      {/* Live M2 VRAM Simulator Preview */}
      {chapter.id === "m2" && <VramQuickLab />}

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

      {/* Phase 2 Explorable Simulator Preview Card */}
      <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)]/60 p-4 space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--primary)]">
          <Sparkles className="h-3.5 w-3.5" />
          Phase 2 Simulator Target
        </div>
        <p className="text-xs text-[var(--muted)]">{chapter.simulatorGoal}</p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {chapter.dods.map((d) => (
            <span
              key={d}
              className="rounded-md border border-[var(--border)] bg-[var(--elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--fg)]"
            >
              {d}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
