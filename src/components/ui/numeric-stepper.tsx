import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface NumericStepperProps {
  id?: string;
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  ariaLabel: string;
  className?: string;
  "data-testid"?: string;
}

export function NumericStepper({
  id,
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  ariaLabel,
  className,
  "data-testid": testId,
}: NumericStepperProps) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));

  return (
    <div
      data-slot="numeric-stepper"
      className={cn(
        "inline-flex h-10 sm:h-9 w-full items-center overflow-hidden rounded-[var(--radius-control)] border border-border-strong bg-secondary/60 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/35",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onChange(clamp(value - step))}
        disabled={value <= min}
        aria-label={`Decrease ${ariaLabel}`}
        className="inline-flex h-full w-9 shrink-0 cursor-pointer items-center justify-center border-r border-border text-muted-foreground transition-[color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-secondary hover:text-foreground active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <input
        id={id}
        data-testid={testId}
        data-no-ring="true"
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed)) onChange(clamp(parsed));
        }}
        className="h-full w-full min-w-[2rem] bg-transparent px-2 text-center font-mono text-xs font-semibold tabular-nums text-foreground focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        onClick={() => onChange(clamp(value + step))}
        disabled={value >= max}
        aria-label={`Increase ${ariaLabel}`}
        className="inline-flex h-full w-9 shrink-0 cursor-pointer items-center justify-center border-l border-border text-muted-foreground transition-[color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-secondary hover:text-foreground active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
