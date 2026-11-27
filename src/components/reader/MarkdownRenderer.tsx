import React, { useEffect, useMemo, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { SlugRegistry } from "@/lib/markdown";
import { useHandbookStore } from "@/store/useHandbookStore";
import { CodeBlock } from "./CodeBlock";
import { MermaidBlock } from "./MermaidBlock";

interface HastNode {
  type?: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function getHastText(node: HastNode): string {
  if (node.type === "text" && typeof node.value === "string") return node.value;
  if (!Array.isArray(node.children)) return "";
  return node.children.map(getHastText).join("");
}

/** Deterministic H2/H3 ID generator matching extractHeadings() (React 19 StrictMode safe). */
function rehypeHeadingIds() {
  return (tree: HastNode) => {
    const slugs = new SlugRegistry();
    const walk = (node: HastNode) => {
      if (node.type === "element" && (node.tagName === "h2" || node.tagName === "h3")) {
        const text = getHastText(node).trim();
        if (text) {
          node.properties = node.properties || {};
          node.properties.id = slugs.next(text);
        }
      }
      if (Array.isArray(node.children)) {
        for (const child of node.children) walk(child);
      }
    };
    walk(tree);
  };
}

interface MarkdownRendererProps {
  chapterId: string;
  content: string;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}

export function MarkdownRenderer({
  chapterId,
  content,
  scrollContainerRef,
}: MarkdownRendererProps) {
  const setActiveSection = useHandbookStore((s) => s.setActiveSection);
  const articleRef = useRef<HTMLElement>(null);

  // Scroll to top when chapter changes
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [chapterId, scrollContainerRef]);

  // Sync activeSectionId with visible headings while scrolling
  useEffect(() => {
    const container = scrollContainerRef.current;
    const article = articleRef.current;
    if (!container || !article) return;

    const headings = Array.from(article.querySelectorAll<HTMLElement>("h2[id], h3[id]"));
    if (headings.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveSection(visible[0].target.id);
        }
      },
      {
        root: container,
        rootMargin: "-10% 0px -70% 0px",
        threshold: 0,
      },
    );

    for (const h of headings) observer.observe(h);
    return () => observer.disconnect();
  }, [chapterId, content, scrollContainerRef, setActiveSection]);

  const remarkPlugins = useMemo(() => [remarkGfm, remarkMath], []);
  const rehypePlugins = useMemo(
    () => [rehypeHeadingIds, [rehypeKatex, { strict: false, throwOnError: false }] as const],
    [],
  );

  return (
    <article ref={articleRef} className="handbook-prose mx-auto max-w-[72ch] pb-16">
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins as never}
        components={{
          pre({ children }) {
            const child = React.Children.toArray(children)[0];
            if (React.isValidElement<{ className?: string; children?: React.ReactNode }>(child)) {
              const cls = child.props.className || "";
              const raw = String(child.props.children ?? "").replace(/\n$/, "");
              const match = /language-([^\s]+)/.exec(cls);
              const lang = match ? match[1] : "text";
              if (lang === "mermaid") {
                return <MermaidBlock code={raw} />;
              }
              return <CodeBlock code={raw} language={lang} />;
            }
            return <pre className="overflow-x-auto rounded-xl border border-border p-4">{children}</pre>;
          },
          code({ className, children, ...props }) {
            return (
              <code
                className={`rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[0.86em] text-primary ${className ?? ""}`}
                {...props}
              >
                {children}
              </code>
            );
          },
          input({ type, checked, ...props }) {
            if (type === "checkbox") {
              return (
                <input
                  type="checkbox"
                  checked={checked}
                  readOnly
                  aria-label={checked ? "Completed checklist item" : "Pending checklist item"}
                  className="mr-1.5 accent-primary"
                  {...props}
                />
              );
            }
            return <input type={type} {...props} />;
          },
          table({ children }) {
            return (
              <div className="my-5 overflow-x-auto rounded-xl border border-border bg-card">
                <table className="w-full border-collapse text-left text-sm">{children}</table>
              </div>
            );
          },
          a({ href = "", children }) {
            if (href.startsWith("http://") || href.startsWith("https://")) {
              return (
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                >
                  {children}
                </a>
              );
            }
            if (href.startsWith("#")) {
              return (
                <a
                  href={href}
                  onClick={(e) => {
                    e.preventDefault();
                    const id = decodeURIComponent(href.slice(1));
                    const target = articleRef.current?.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
                    target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className="text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                >
                  {children}
                </a>
              );
            }
            return (
              <span
                title={`Handbook repo path: ${href}`}
                className="inline-flex items-center rounded-md border border-border bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground"
              >
                {children}
              </span>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </article>
  );
}
