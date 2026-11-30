import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

type OptionElement = React.ReactElement<{
  value?: string | number | readonly string[];
  children?: React.ReactNode;
}>;

function collectOptions(children: React.ReactNode): OptionElement[] {
  const options: OptionElement[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === "option") {
      options.push(child as OptionElement);
    } else if (child.type === "optgroup" || child.type === React.Fragment) {
      const props = child.props as { children?: React.ReactNode };
      options.push(...collectOptions(props.children));
    }
  });
  return options;
}

export function Select({
  className,
  children,
  value,
  defaultValue,
  onChange,
  ...props
}: React.ComponentProps<"select">) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue ?? "");
  const isControlled = value !== undefined;
  const currentValue = isControlled ? value : uncontrolledValue;

  const options = React.useMemo(() => collectOptions(children), [children]);
  const selectedOption =
    options.find((opt) => {
      const optVal = opt.props.value !== undefined ? opt.props.value : opt.props.children;
      return String(optVal ?? "") === String(currentValue ?? "");
    }) ?? options[0];

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (!isControlled) {
      setUncontrolledValue(e.target.value);
    }
    onChange?.(e);
  };

  return (
    <div className="relative inline-flex w-full min-w-0 items-center">
      <select
        data-slot="select"
        data-no-ring
        value={value}
        defaultValue={isControlled ? undefined : defaultValue}
        onChange={handleChange}
        className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        {...props}
      >
        {children}
      </select>
      <div
        aria-hidden="true"
        className={cn(
          "flex h-10 sm:h-9 w-full min-w-0 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border-strong bg-secondary/70 px-2.5 text-xs font-medium whitespace-nowrap text-foreground transition-colors duration-150 peer-hover:bg-secondary peer-focus-visible:border-ring peer-focus-visible:ring-[2px] peer-focus-visible:ring-ring/30 peer-disabled:opacity-50",
          className,
        )}
      >
        <span className="min-w-0 truncate">{selectedOption?.props.children}</span>
        <ChevronDown
          className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
