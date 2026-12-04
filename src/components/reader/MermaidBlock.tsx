import { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, Code2, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { StatusBanner } from "@/components/ui/status-banner";
import { useHandbookStore } from "@/store/useHandbookStore";

interface MermaidBlockProps {
  code: string;
}

let mermaidModulePromise: Promise<typeof import("mermaid")> | null = null;
let renderQueue: Promise<void> = Promise.resolve();
let renderSeq = 0;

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

        const isDark = theme === "dark";
        mermaid.initialize({
          startOnLoad: false,
          suppressErrorRendering: true,
          securityLevel: "strict",
          theme: isDark ? "dark" : "base",
          themeVariables: isDark
            ? {
                background: "#111827",
                mainBkg: "#1e293b",
                primaryColor: "#1e293b",
                primaryTextColor: "#f1f5f9",
                primaryBorderColor: "#38bdf8",
                nodeBorder: "#38bdf8",
                lineColor: "#94a3b8",
                secondaryColor: "#0f172a",
                tertiaryColor: "#1e293b",
                edgeLabelBackground: "#1e293b",
                clusterBkg: "#0f172a",
                clusterBorder: "#475569",
                titleColor: "#f1f5f9",
                textColor: "#f1f5f9",
                fontSize: "13px",
              }
            : {
                background: "#ffffff",
                mainBkg: "#f1f5f9",
                primaryColor: "#f1f5f9",
                primaryTextColor: "#0f172a",
                primaryBorderColor: "#0284c7",
                nodeBorder: "#0284c7",
                lineColor: "#475569",
                secondaryColor: "#e0f2fe",
                secondaryTextColor: "#0f172a",
                secondaryBorderColor: "#0284c7",
                tertiaryColor: "#f8fafc",
                tertiaryTextColor: "#0f172a",
                tertiaryBorderColor: "#cbd5e1",
                edgeLabelBackground: "#f8fafc",
                clusterBkg: "#f8fafc",
                clusterBorder: "#94a3b8",
                titleColor: "#0f172a",
                textColor: "#0f172a",
                fontSize: "13px",
              },
          fontFamily: '"Noto Sans Thai Variable", "Noto Sans Thai", "Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
        });

        renderSeq += 1;
        const res = await mermaid.render(`${safeId}-${theme}-${renderSeq}`, code);
        if (!cancelled) {
          setSvg(res.svg);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSvg("");
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [code, inView, safeId, theme]);

  return (
    <div
      ref={containerRef}
      data-testid="mermaid-diagram"
      className="mermaid-diagram my-5 overflow-hidden rounded-[var(--radius-container)] border border-border bg-card"
    >
      <div className="flex items-center justify-between border-b border-border bg-secondary/60 px-3.5 py-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--tone-cyan)]">
          <Workflow className="h-3.5 w-3.5" aria-hidden="true" />
          Architecture Diagram (Mermaid)
        </span>
        <div className="flex items-center gap-1.5">
          {!failed && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={showSource}
              onClick={() => setShowSource((v) => !v)}
              className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              {showSource ? "Diagram" : "Source"}
            </Button>
          )}
          <CopyButton
            text={code}
            size="sm"
            variant="outline"
            className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
          />
        </div>
      </div>

      {failed ? (
        <div data-testid="mermaid-fallback" className="space-y-2 p-4">
          <StatusBanner
            tone="amber"
            icon={<AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            ไม่สามารถเรนเดอร์แผนภาพ Mermaid ได้ — แสดงซอร์สโค้ดแทน
          </StatusBanner>
          <pre className="overflow-x-auto rounded-[var(--radius-control)] border border-border bg-[var(--code-bg)] p-3 text-xs leading-relaxed text-foreground">
            <code className="font-mono">{code}</code>
          </pre>
        </div>
      ) : showSource ? (
        <pre className="overflow-x-auto bg-[var(--code-bg)] p-4 text-xs leading-relaxed text-foreground">
          <code className="font-mono">{code}</code>
        </pre>
      ) : svg ? (
        <div
          data-testid="mermaid-svg"
          className="flex justify-center overflow-x-auto p-4 [&_svg]:h-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div
          role="status"
          aria-live="polite"
          className="p-6 text-center text-xs text-muted-foreground"
        >
          Rendering architecture diagram…
        </div>
      )}
    </div>
  );
}
