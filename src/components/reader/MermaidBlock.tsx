import { useEffect, useId, useState } from "react";
import mermaid from "mermaid";
import { Check, Code2, Copy, Workflow } from "lucide-react";
import { useHandbookStore } from "@/store/useHandbookStore";

interface MermaidBlockProps {
  code: string;
}

export function MermaidBlock({ code }: MermaidBlockProps) {
  const rawId = useId();
  const safeId = `mermaid-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const theme = useHandbookStore((s) => s.theme);

  const [svg, setSvg] = useState<string>("");
  const [showSource, setShowSource] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);

    mermaid.initialize({
      startOnLoad: false,
      suppressErrorRendering: true,
      securityLevel: "loose",
      theme: theme === "dark" ? "dark" : "default",
      fontFamily: '"Noto Sans Thai", Inter, ui-sans-serif, system-ui, sans-serif',
    });

    mermaid
      .render(`${safeId}-${theme}`, code)
      .then((res) => {
        if (!cancelled) {
          setSvg(res.svg);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [code, safeId, theme]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      data-testid="mermaid-diagram"
      className="mermaid-diagram my-5 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--elevated)] px-3.5 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--primary)]">
          <Workflow className="h-3.5 w-3.5" />
          Architecture Diagram (Mermaid)
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--muted)] hover:text-[var(--fg)]"
          >
            <Code2 className="h-3.5 w-3.5" />
            {showSource ? "Diagram" : "Source"}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--muted)] hover:text-[var(--fg)]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>

      {showSource || failed ? (
        <pre className="overflow-x-auto p-4 text-xs leading-relaxed text-[var(--fg)]">
          <code className="font-mono">{code}</code>
        </pre>
      ) : svg ? (
        <div
          className="overflow-x-auto p-4 flex justify-center [&_svg]:max-w-full [&_svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="p-6 text-center text-xs text-[var(--muted)]">Rendering architecture diagram...</div>
      )}
    </div>
  );
}
