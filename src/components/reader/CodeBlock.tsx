import { Terminal } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";

interface CodeBlockProps {
  code: string;
  language?: string;
}

export function CodeBlock({ code, language = "text" }: CodeBlockProps) {
  return (
    <div className="my-4 overflow-hidden rounded-[var(--radius-container)] border border-border bg-[var(--code-bg)]">
      <div className="flex items-center justify-between border-b border-border bg-secondary/60 px-3.5 py-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-mono font-medium text-muted-foreground">
          <Terminal className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {language}
        </span>
        <CopyButton
          text={code}
          size="sm"
          variant="outline"
          ariaLabel="Copy code"
          className="h-9 px-2.5 text-xs sm:h-7"
        />
      </div>
      <pre className="overflow-x-auto p-4 text-[13px] leading-relaxed text-foreground">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}
