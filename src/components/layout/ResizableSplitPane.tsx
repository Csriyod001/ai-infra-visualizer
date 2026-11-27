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

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSplitRatio(splitRatio - 2);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setSplitRatio(splitRatio + 2);
      } else if (e.key === "Home") {
        e.preventDefault();
        setSplitRatio(35);
      } else if (e.key === "End") {
        e.preventDefault();
        setSplitRatio(72);
      }
    },
    [setSplitRatio, splitRatio],
  );

  return (
    <div
      ref={containerRef}
      className="flex min-h-0 flex-1 overflow-hidden"
      style={{ "--split-ratio": `${splitRatio}%` } as React.CSSProperties}
    >
      {/* Left Pane (Reader): 100% width on mobile, splitRatio on lg+ */}
      <div
        className={`min-h-0 min-w-0 flex-1 overflow-hidden ${
          mobileView === "reader" ? "flex" : "hidden lg:flex"
        } ${rightPaneOpen ? "lg:basis-[var(--split-ratio)] lg:grow-0 lg:shrink-0" : ""}`}
      >
        {left}
      </div>

      {/* Draggable & Keyboard-Accessible Divider (Desktop only) */}
      {rightPaneOpen && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize handbook and visualizer panes"
          aria-valuenow={splitRatio}
          aria-valuemin={35}
          aria-valuemax={72}
          onPointerDown={onPointerDown}
          onKeyDown={onKeyDown}
          className="hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-border/60 transition-colors hover:bg-primary focus-visible:bg-primary lg:flex"
        >
          <div className="h-8 w-0.5 rounded-full bg-muted-foreground/50" />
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
