import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const statusBannerVariants = cva(
  "flex items-start gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-xs leading-relaxed",
  {
    variants: {
      tone: {
        cyan: "border-[var(--tone-cyan-border)] bg-[var(--tone-cyan-bg)] text-[var(--tone-cyan)]",
        emerald: "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)]",
        amber: "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber)]",
        rose: "border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)]",
      },
    },
    defaultVariants: {
      tone: "cyan",
    },
  },
);

export interface StatusBannerProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof statusBannerVariants> {
  icon?: React.ReactNode;
}

export function StatusBanner({
  className,
  tone = "cyan",
  icon,
  children,
  ...props
}: StatusBannerProps) {
  return (
    <div
      data-slot="status-banner"
      data-tone={tone}
      className={cn(statusBannerVariants({ tone }), className)}
      {...props}
    >
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
