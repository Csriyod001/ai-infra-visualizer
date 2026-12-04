import { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import type { PacketStatus } from "@/engine/traceSchema";

export interface PacketEdgeData extends Record<string, unknown> {
  active?: boolean;
  reverse?: boolean;
  status?: PacketStatus;
  label?: string;
  packetId?: string;
  stepKey?: string;
  reducedMotion?: boolean;
  dimmed?: boolean;
  dashed?: boolean;
}

const STATUS_STYLE: Record<
  PacketStatus,
  { stroke: string; bg: string; border: string; shortLabel: string }
> = {
  ok: {
    stroke: "var(--tone-emerald)",
    bg: "var(--tone-emerald-bg)",
    border: "var(--tone-emerald-border)",
    shortLabel: "OK",
  },
  cached: {
    stroke: "var(--tone-cyan)",
    bg: "var(--tone-cyan-bg)",
    border: "var(--tone-cyan-border)",
    shortLabel: "CACHE HIT",
  },
  shed_429: {
    stroke: "var(--tone-amber)",
    bg: "var(--tone-amber-bg)",
    border: "var(--tone-amber-border)",
    shortLabel: "429 SHED",
  },
  dropped: {
    stroke: "var(--tone-rose)",
    bg: "var(--tone-rose-bg)",
    border: "var(--tone-rose-border)",
    shortLabel: "DROP",
  },
  failover: {
    stroke: "var(--tone-amber)",
    bg: "var(--tone-amber-bg)",
    border: "var(--tone-amber-border)",
    shortLabel: "FAILOVER",
  },
  error: {
    stroke: "var(--tone-rose)",
    bg: "var(--tone-rose-bg)",
    border: "var(--tone-rose-border)",
    shortLabel: "ERR 503",
  },
  scaling: {
    stroke: "var(--tone-cyan)",
    bg: "var(--tone-cyan-bg)",
    border: "var(--tone-cyan-border)",
    shortLabel: "SCALE",
  },
};

export const PacketEdge = memo(function PacketEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  data,
}: EdgeProps<Edge<PacketEdgeData>>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 8,
  });

  const isActive = !!data?.active && !data?.dimmed;
  const status: PacketStatus = data?.status ?? "ok";
  const palette = STATUS_STYLE[status];
  const reducedMotion = !!data?.reducedMotion;

  const strokeColor = isActive ? palette.stroke : "var(--border-strong)";
  const strokeWidth = isActive ? 2.5 : 1.5;
  const strokeOpacity = data?.dimmed ? 0.25 : isActive ? 1 : 0.75;

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          ...style,
          stroke: strokeColor,
          strokeWidth,
          strokeOpacity,
          strokeDasharray: data?.dashed ? "5 4" : style?.strokeDasharray,
          transition: reducedMotion
            ? "none"
            : "stroke 150ms var(--ease-out), stroke-opacity 150ms var(--ease-out)",
        }}
      />

      {isActive && !reducedMotion && (
        <circle
          key={`${id}-${data?.stepKey ?? "0"}`}
          r={5}
          fill={palette.stroke}
          stroke="var(--card)"
          strokeWidth={1.5}
          className="pointer-events-none"
        >
          <animateMotion
            dur="0.95s"
            repeatCount="indefinite"
            path={edgePath}
            keyPoints={data?.reverse ? "1;0" : "0;1"}
            keyTimes="0;1"
            calcMode="linear"
          />
        </circle>
      )}

      {isActive && (
        <EdgeLabelRenderer>
          <div
            data-testid={`packet-pill-${id}`}
            title={data?.label}
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              borderColor: palette.border,
              backgroundColor: "var(--card)",
              color: palette.stroke,
            }}
            className="pointer-events-none z-10 inline-flex items-center rounded-[var(--radius-control)] border px-1.5 py-0.5 font-mono text-[10px] font-bold whitespace-nowrap shadow-none transition-opacity duration-150 ease-[var(--ease-out)]"
          >
            {palette.shortLabel}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});
