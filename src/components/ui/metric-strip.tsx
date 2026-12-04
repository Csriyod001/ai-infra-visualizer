import * as React from "react";
import { cn } from "@/lib/utils";

export type MetricTone = "neutral" | "cyan" | "emerald" | "amber" | "rose";

const TONE_VALUE_CLASS: Record<MetricTone, string> = {
  neutral: "text-foreground",
  cyan: "text-[var(--tone-cyan)]",
  emerald: "text-[var(--tone-emerald)]",
  amber: "text-[var(--tone-amber)]",
  rose: "text-[var(--tone-rose)]",
};

export function MetricStrip({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="metric-strip"
      className={cn(
        "grid overflow-hidden rounded-[var(--radius-control)] border border-border bg-border gap-px",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface MetricCellProps {
  label: string;
  value: React.ReactNode;
  sublabel?: React.ReactNode;
  tone?: MetricTone;
  className?: string;
}

export function MetricCell({
  label,
  value,
  sublabel,
  tone = "neutral",
  className,
}: MetricCellProps) {
  return (
    <div
      data-slot="metric-cell"
      className={cn("flex min-w-0 flex-col justify-between gap-0.5 bg-card px-3 py-2", className)}
    >
      <span className="text-[11px] font-medium leading-tight text-muted-foreground">{label}</span>
      <span className={cn("font-mono text-sm font-bold tabular-nums", TONE_VALUE_CLASS[tone])}>
        {value}
      </span>
      {sublabel && (
        <span className="font-mono text-[10px] leading-snug tabular-nums text-muted-foreground break-words">
          {sublabel}
        </span>
      )}
    </div>
  );
}
