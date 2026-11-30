import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-10 sm:h-9 w-full min-w-0 rounded-[var(--radius-control)] border border-border-strong bg-secondary/60 px-3 py-1.5 text-sm sm:text-xs text-foreground placeholder:text-muted-foreground transition-colors duration-150 focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/30 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
