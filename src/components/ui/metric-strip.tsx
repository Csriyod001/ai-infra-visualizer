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
        "grid overflow-hidden rounded-[var(--radius-control)] border border-border bg-card divide-y divide-border sm:divide-y-0 sm:divide-x",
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
      className={cn("flex min-w-0 flex-col justify-between gap-0.5 px-3 py-2", className)}
    >
      <span className="truncate text-[11px] font-medium text-muted-foreground">{label}</span>
      <span className={cn("font-mono text-sm font-bold tabular-nums", TONE_VALUE_CLASS[tone])}>
        {value}
      </span>
      {sublabel && (
        <span className="truncate font-mono text-[10px] tabular-nums text-muted-foreground">
          {sublabel}
        </span>
      )}
    </div>
  );
}
