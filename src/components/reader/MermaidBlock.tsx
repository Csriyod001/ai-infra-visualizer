import { useEffect, useId, useRef, useState } from "react";
import { Check, Code2, Copy, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHandbookStore } from "@/store/useHandbookStore";

interface MermaidBlockProps {
  code: string;
}

let mermaidModulePromise: Promise<typeof import("mermaid")> | null = null;
let renderQueue: Promise<void> = Promise.resolve();

function getMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import("mermaid");
  }
  return mermaidModulePromise;
}

export function MermaidBlock({ code }: MermaidBlockProps) {
  const rawId = useId();
  const safeId = `mermaid-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const theme = useHandbookStore((s) => s.theme);

  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [svg, setSvg] = useState<string>("");
  const [showSource, setShowSource] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || inView) return;

    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    setFailed(false);

    renderQueue = renderQueue
      .then(async () => {
        if (cancelled) return;
        const { default: mermaid } = await getMermaid();
        if (cancelled) return;

        mermaid.initialize({
          startOnLoad: false,
          suppressErrorRendering: true,
          securityLevel: "loose",
          theme: theme === "dark" ? "dark" : "default",
          fontFamily: '"Noto Sans Thai Variable", "Noto Sans Thai", "Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
        });

        const res = await mermaid.render(`${safeId}-${theme}`, code);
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
  }, [code, inView, safeId, theme]);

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
      ref={containerRef}
      data-testid="mermaid-diagram"
      className="mermaid-diagram my-5 overflow-hidden rounded-xl border border-border bg-card shadow-xs"
    >
      <div className="flex items-center justify-between border-b border-border bg-secondary/70 px-3.5 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--tone-cyan)]">
          <Workflow className="h-3.5 w-3.5" aria-hidden="true" />
          Architecture Diagram (Mermaid)
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setShowSource((v) => !v)}
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            {showSource ? "Diagram" : "Source"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={handleCopy}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--tone-emerald)]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copied ? "Copied" : "Copy"}</span>
          </Button>
        </div>
      </div>

      {showSource || failed ? (
        <pre className="overflow-x-auto p-4 text-xs leading-relaxed text-foreground">
          <code className="font-mono">{code}</code>
        </pre>
      ) : svg ? (
        <div
          className="flex justify-center overflow-x-auto p-4 [&_svg]:h-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="p-6 text-center text-xs text-muted-foreground">
          Rendering architecture diagram...
        </div>
      )}
    </div>
  );
}
