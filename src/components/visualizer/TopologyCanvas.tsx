import { memo, useEffect, useMemo, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useHandbookStore } from "@/store/useHandbookStore";
import type { ModuleTopology, NodeTone, TopoNodeMeta } from "./moduleTopologies";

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

const TopoNode = memo(function TopoNode({ data, selected }: NodeProps<Node<TopoNodeMeta>>) {
  return (
    <div
      className="min-w-[144px] rounded-xl border bg-card px-3 py-2 text-center shadow-xs transition-shadow"
      style={{
        borderColor: TONE_BORDER[data.tone],
        boxShadow: selected ? `0 0 0 2px ${TONE_TEXT[data.tone]}` : undefined,
      }}
    >
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !bg-border" />
      <div className="text-xs font-semibold text-foreground">{data.label}</div>
      {data.port && (
        <div className="mt-0.5 font-mono text-[10px] font-semibold" style={{ color: TONE_TEXT[data.tone] }}>
          {data.port}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !bg-border" />
    </div>
  );
});

const nodeTypes = { topo: TopoNode };

interface TopologyCanvasProps {
  chapterId: string;
  chapterCode: string;
  topo: ModuleTopology;
}

export default function TopologyCanvas({ chapterId, chapterCode, topo }: TopologyCanvasProps) {
  const theme = useHandbookStore((s) => s.theme);
  const [selectedNode, setSelectedNode] = useState<TopoNodeMeta | null>(topo.nodes[0]?.data ?? null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    setSelectedNode(topo.nodes[0]?.data ?? null);
  }, [chapterId, topo.nodes]);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const edges = useMemo(
    () => (reducedMotion ? topo.edges.map((e) => ({ ...e, animated: false })) : topo.edges),
    [topo.edges, reducedMotion],
  );

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="flex flex-row items-center justify-between border-b border-border bg-secondary/60 px-3.5 py-2.5">
        <CardTitle className="text-xs font-semibold">
          Interactive System Topology ({chapterCode})
        </CardTitle>
        <span className="text-[11px] text-muted-foreground">
          คลิก Node เพื่อดูรายละเอียด &amp; Guardrail
        </span>
      </CardHeader>

      <div style={{ height: 280 }}>
        <ReactFlow<Node<TopoNodeMeta>>
          key={chapterId}
          nodes={topo.nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          forceColorMode={theme}
          fitView
          nodesDraggable={false}
          onNodeClick={(_e, node) => setSelectedNode(node.data)}
          proOptions={{ hideAttribution: true }}
          ariaLabelConfig={{
            "node.a11yDescription.default": "System topology node. Click or press Enter to inspect guardrail.",
          }}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>

      {selectedNode && (
        <CardContent className="space-y-1.5 border-t border-border bg-secondary/40 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-foreground">
              <span>{selectedNode.label}</span>
              {selectedNode.port && (
                <Badge variant="outline" className="font-mono text-[10px]">
                  {selectedNode.port}
                </Badge>
              )}
            </div>
            <span className="text-[11px] text-muted-foreground">{selectedNode.role}</span>
          </div>
          <div className="text-[11px] font-medium text-[var(--tone-emerald)]">
            <b>Guardrail:</b> {selectedNode.guardrail}
          </div>
        </CardContent>
      )}
    </Card>
  );
}
