import React, { useCallback, useEffect, useRef } from "react";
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
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      dragCleanupRef.current?.();
      const onMove = (ev: PointerEvent) => {
        const el = containerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0) return;
        const pct = ((ev.clientX - rect.left) / rect.width) * 100;
        setSplitRatio(pct);
      };
      const cleanup = () => {
        document.body.style.userSelect = "";
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", cleanup);
        window.removeEventListener("pointercancel", cleanup);
        if (dragCleanupRef.current === cleanup) {
          dragCleanupRef.current = null;
        }
      };
      document.body.style.userSelect = "none";
      dragCleanupRef.current = cleanup;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", cleanup);
      window.addEventListener("pointercancel", cleanup);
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

      {/* Hairline Draggable & Keyboard-Accessible Divider (Desktop only) */}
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
          className="relative hidden w-px shrink-0 cursor-col-resize bg-border transition-colors duration-150 before:absolute before:inset-y-0 before:-inset-x-1.5 before:content-[''] after:absolute after:top-1/2 after:left-1/2 after:h-8 after:w-1 after:-translate-x-1/2 after:-translate-y-1/2 after:rounded-full after:bg-border-strong after:opacity-0 after:transition-opacity after:duration-150 after:content-[''] hover:bg-primary hover:after:bg-primary hover:after:opacity-100 focus-visible:bg-primary focus-visible:after:bg-primary focus-visible:after:opacity-100 lg:flex"
        />
      )}

      {/* Right Pane (Visualizer Stage) — always available on mobile when Visualizer tab is active */}
      {(rightPaneOpen || mobileView === "visualizer") && (
        <div
          className={`min-h-0 min-w-0 flex-1 overflow-hidden ${
            rightPaneOpen
              ? mobileView === "visualizer"
                ? "flex"
                : "hidden lg:flex"
              : "flex lg:hidden"
          }`}
        >
          {right}
        </div>
      )}
    </div>
  );
}
