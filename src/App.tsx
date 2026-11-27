import { useMemo, useState } from "react";
import katex from "katex";
import { Background, Controls, ReactFlow, type Edge, type Node } from "@xyflow/react";
import { CHAPTER_REGISTRY, countLines } from "@/lib/ssot";
import { MODEL_CATALOG, calculateVramSizing } from "@/engine/vram";

const nodeStyle = { background: "var(--card)", color: "var(--fg)", border: "1px solid var(--border)", borderRadius: 8, padding: 8, fontSize: 13 };

const nodes: Node[] = [
  { id: "client", position: { x: 0, y: 40 }, data: { label: "Client" }, style: nodeStyle },
  { id: "litellm", position: { x: 180, y: 40 }, data: { label: "LiteLLM :4000" }, style: nodeStyle },
  { id: "epp", position: { x: 380, y: 40 }, data: { label: "EPP :9002" }, style: nodeStyle },
  { id: "vllm", position: { x: 580, y: 40 }, data: { label: "vLLM V1 :8000" }, style: nodeStyle },
];
const edges: Edge[] = [
  { id: "e1", source: "client", target: "litellm", animated: true },
  { id: "e2", source: "litellm", target: "epp", animated: true },
  { id: "e3", source: "epp", target: "vllm", animated: true },
];

const card = "rounded-xl border p-4 space-y-2";
const cardStyle = { background: "var(--card)", borderColor: "var(--border)" };

export default function App() {
  const [dark, setDark] = useState(true);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
  };

  const loaded = CHAPTER_REGISTRY.filter((c) => c.content.length > 0).length;
  const totalLines = CHAPTER_REGISTRY.reduce((n, c) => n + countLines(c.content), 0);

  const formula = useMemo(
    () => katex.renderToString("M_{\\text{kv/token}} = 2 \\cdot L \\cdot H_{\\text{kv}} \\cdot d_{\\text{head}} \\cdot B_{\\text{kv}}", { throwOnError: false }),
    [],
  );

  const awq = calculateVramSizing(MODEL_CATALOG["Qwen/Qwen2.5-7B-Instruct"], { weightPrecision: "int4_awq", seqLen: 4096, concurrentSeqs: 32, gpuMemoryUtilization: 0.92 });
  const llama = calculateVramSizing(MODEL_CATALOG["meta-llama/Llama-3.1-8B-Instruct"], { seqLen: 8192, concurrentSeqs: 32, gpuMemoryUtilization: 1.0 });

  return (
    <main className="mx-auto max-w-5xl space-y-4 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">AI Infrastructure Interactive Visualizer — Phase 0</h1>
        <button data-testid="theme-toggle" onClick={toggle} className="rounded-lg border px-3 py-1.5 text-sm" style={cardStyle}>
          {dark ? "Dark" : "Light"} mode
        </button>
      </header>

      <section className={card} style={cardStyle}>
        <h2 className="font-semibold">SSOT Connection (read-only ../handbook)</h2>
        <p data-testid="ssot-badge" className="tabular-nums text-emerald-500">
          {loaded} / {CHAPTER_REGISTRY.length} Chapters loaded · {totalLines.toLocaleString()} lines
        </p>
      </section>

      <section className={card} style={cardStyle}>
        <h2 className="font-semibold">KaTeX</h2>
        <div data-testid="katex" dangerouslySetInnerHTML={{ __html: formula }} />
      </section>

      <section className={card} style={cardStyle}>
        <h2 className="font-semibold">VRAM parity (src/engine/vram.ts)</h2>
        <p className="tabular-nums text-sm">
          Qwen2.5-7B-AWQ: total {awq.totalVramGb} GB · fits 24GB: <b>{String(awq.fitsGpu)}</b> · max C = {awq.maxConcurrentSeqsOnGpu}
        </p>
        <p className="tabular-nums text-sm">
          Llama-3.1-8B FP16: total {llama.totalVramGb} GB · fits 24GB: <b className="text-rose-500">{String(llama.fitsGpu)}</b>
        </p>
      </section>

      <section className={card} style={cardStyle}>
        <h2 className="font-semibold">React Flow smoke canvas</h2>
        <div style={{ height: 180 }}>
          <ReactFlow nodes={nodes} edges={edges} fitView nodesDraggable={false} proOptions={{ hideAttribution: true }}>
            <Background />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </section>
    </main>
  );
}
