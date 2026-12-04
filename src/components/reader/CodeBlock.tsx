import { Terminal } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";

interface CodeBlockProps {
  code: string;
  language?: string;
}

export function CodeBlock({ code, language = "text" }: CodeBlockProps) {
  const lineCount = code ? code.split("\n").length : 0;

  return (
    <div className="my-4 overflow-hidden rounded-[var(--radius-container)] border border-border bg-[var(--code-bg)]">
      <div className="flex items-center justify-between border-b border-border bg-secondary/60 px-3.5 py-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-mono font-medium text-muted-foreground">
          <Terminal className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>{language}</span>
          {lineCount > 1 && (
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground/80">
              · {lineCount} lines
            </span>
          )}
        </span>
        <CopyButton
          text={code}
          size="sm"
          variant="outline"
          ariaLabel="Copy code"
          className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
        />
      </div>
      <pre tabIndex={0} className="overflow-x-auto p-4 text-[13px] leading-relaxed text-foreground">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}
