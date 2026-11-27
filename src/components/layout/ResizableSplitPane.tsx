import React, { useCallback, useRef } from "react";
import { useHandbookStore } from "@/store/useHandbookStore";

interface ResizableSplitPaneProps {
  left: React.ReactNode;
  right: React.ReactNode;
}

export function ResizableSplitPane({ left, right }: ResizableSplitPaneProps) {
  const splitRatio = useHandbookStore((s) => s.splitRatio);
  const setSplitRatio = useHandbookStore((s) => s.setSplitRatio);
  const rightPaneOpen = useHandbookStore((s) => s.rightPaneOpen);
  const mobileView = useHandbookStore((s) => s.mobileView);
  const containerRef = useRef<HTMLDivElement>(null);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const onMove = (ev: PointerEvent) => {
        const el = containerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0) return;
        const pct = ((ev.clientX - rect.left) / rect.width) * 100;
        setSplitRatio(pct);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [setSplitRatio],
  );

  return (
    <div ref={containerRef} className="flex min-h-0 flex-1 overflow-hidden">
      {/* Left Pane (Reader) */}
      <div
        className={`min-h-0 min-w-0 flex-1 overflow-hidden ${
          mobileView === "reader" ? "flex" : "hidden lg:flex"
        }`}
        style={rightPaneOpen ? { flex: `0 0 ${splitRatio}%` } : undefined}
      >
        {left}
      </div>

      {/* Draggable Divider (Desktop only) */}
      {rightPaneOpen && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize handbook and visualizer panes"
          onPointerDown={onPointerDown}
          className="hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-[var(--border)]/60 transition-colors hover:bg-[var(--primary)]"
        >
          <div className="h-8 w-0.5 rounded-full bg-[var(--muted)]/50" />
        </div>
      )}

      {/* Right Pane (Visualizer Stage) */}
      {rightPaneOpen && (
        <div
          className={`min-h-0 min-w-0 flex-1 overflow-hidden ${
            mobileView === "visualizer" ? "flex" : "hidden lg:flex"
          }`}
        >
          {right}
        </div>
      )}
    </div>
  );
}
