import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { SlugRegistry, preprocessHandbookMath, slugifyHeading } from "@/lib/markdown";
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

const SAFE_BR_SEQUENCE_RE = /^(?:<br\s*\/?>\s*)+$/i;
const SAFE_BR_TOKEN_RE = /<br\s*\/?>/gi;

/**
 * Safely converts standalone `<br>` / `<br/>` / `<br />` raw HTML nodes into real `<br />`
 * elements without enabling `rehype-raw`, keeping all other HTML inert (zero XSS).
 */
export function rehypeSafeLineBreaks() {
  return (tree: HastNode) => {
    const walk = (node: HastNode) => {
      if (!Array.isArray(node.children)) return;
      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        if (
          child.type === "raw" &&
          typeof child.value === "string" &&
          SAFE_BR_SEQUENCE_RE.test(child.value.trim())
        ) {
          const matches = child.value.match(SAFE_BR_TOKEN_RE);
          const count = matches ? matches.length : 1;
          const brNodes: HastNode[] = Array.from({ length: count }, () => ({
            type: "element",
            tagName: "br",
            properties: {},
            children: [],
          }));
          node.children.splice(i, 1, ...brNodes);
          i += brNodes.length - 1;
        } else {
          walk(child);
        }
      }
    };
    walk(tree);
  };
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
  suppressScrollSyncUntilRef?: React.RefObject<number>;
}

function ScrollableTable({ children }: { children: React.ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollFades = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(maxScroll - el.scrollLeft > 2);
  }, []);

  useEffect(() => {
    updateScrollFades();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateScrollFades);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children, updateScrollFades]);

  return (
    <div className="relative my-5 overflow-hidden rounded-[var(--radius-container)] border border-border bg-card">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-card via-card/85 to-transparent transition-opacity duration-150 ${
          canScrollLeft ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-card via-card/85 to-transparent transition-opacity duration-150 ${
          canScrollRight ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        ref={scrollRef}
        role="region"
        aria-label="Scrollable data table"
        tabIndex={0}
        onScroll={updateScrollFades}
        className="overflow-x-auto"
      >
        <table className="w-full border-collapse text-left text-sm">{children}</table>
      </div>
    </div>
  );
}

export function MarkdownRenderer({
  chapterId,
  content,
  scrollContainerRef,
  suppressScrollSyncUntilRef,
}: MarkdownRendererProps) {
  const setActiveSection = useHandbookStore((s) => s.setActiveSection);
  const articleRef = useRef<HTMLElement>(null);
  const localSuppressUntilRef = useRef<number>(0);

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
        if (container.offsetParent === null) return;
        const suppressUntil = Math.max(
          localSuppressUntilRef.current,
          suppressScrollSyncUntilRef?.current ?? 0,
        );
        if (Date.now() < suppressUntil) return;

        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveSection(visible[0].target.id);
        }
      },
      {
        root: container,
        rootMargin: "0px 0px -70% 0px",
        threshold: 0,
      },
    );

    for (const h of headings) observer.observe(h);
    return () => observer.disconnect();
  }, [chapterId, content, scrollContainerRef, setActiveSection, suppressScrollSyncUntilRef]);

  // Zero-re-render Reader-to-Sim sync cue on the active heading
  useEffect(() => {
    const article = articleRef.current;
    if (!article) return;

    const applyActiveHeading = (sectionId: string | null) => {
      const prev = article.querySelectorAll<HTMLElement>('[data-active-section="true"]');
      for (const el of prev) {
        if (el.id !== sectionId) {
          el.removeAttribute("data-active-section");
        }
      }
      if (sectionId) {
        const next = article.querySelector<HTMLElement>(`#${CSS.escape(sectionId)}`);
        if (next) {
          next.setAttribute("data-active-section", "true");
        }
      }
    };

    applyActiveHeading(useHandbookStore.getState().activeSectionId);
    return useHandbookStore.subscribe((state, prevState) => {
      if (state.activeSectionId !== prevState.activeSectionId) {
        applyActiveHeading(state.activeSectionId);
      }
    });
  }, [chapterId, content]);

  const normalizedContent = useMemo(() => preprocessHandbookMath(content), [content]);
  const remarkPlugins = useMemo(() => [remarkGfm, remarkMath], []);
  const rehypePlugins = useMemo(
    () => [rehypeSafeLineBreaks, rehypeHeadingIds, [rehypeKatex, { strict: false, throwOnError: false }] as const],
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
                return <MermaidBlock key={raw} code={raw} />;
              }
              return <CodeBlock code={raw} language={lang} />;
            }
            return (
              <pre className="overflow-x-auto rounded-[var(--radius-container)] border border-border bg-[var(--code-bg)] p-4">
                {children}
              </pre>
            );
          },
          code({ className, children, ...props }) {
            return (
              <code
                className={`rounded-[var(--radius-control)] bg-secondary px-1.5 py-0.5 font-mono text-[0.86em] text-primary ${className ?? ""}`}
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
            return <ScrollableTable>{children}</ScrollableTable>;
          },
          a({ href = "", children }) {
            if (href.startsWith("http://") || href.startsWith("https://")) {
              return (
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline decoration-primary/40 underline-offset-4 transition-colors duration-150 hover:decoration-primary"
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
                    let id = href.slice(1);
                    try {
                      id = decodeURIComponent(id);
                    } catch {
                      // fallback to raw fragment if malformed percent-encoding
                    }
                    const container = articleRef.current;
                    if (!container) return;
                    const normalizedId = slugifyHeading(id);
                    const target =
                      container.querySelector<HTMLElement>(`#${CSS.escape(id)}`) ??
                      container.querySelector<HTMLElement>(`#${CSS.escape(normalizedId)}`);
                    if (target) {
                      const until = Date.now() + 800;
                      localSuppressUntilRef.current = until;
                      if (suppressScrollSyncUntilRef) {
                        suppressScrollSyncUntilRef.current = until;
                      }
                      setActiveSection(target.id);
                      target.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                  }}
                  className="text-primary underline decoration-primary/40 underline-offset-4 transition-colors duration-150 hover:decoration-primary"
                >
                  {children}
                </a>
              );
            }
            return (
              <span
                title={`Handbook repo path: ${href}`}
                className="inline-flex items-center rounded-[var(--radius-control)] border border-border bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground"
              >
                {children}
              </span>
            );
          },
        }}
      >
        {normalizedContent}
      </ReactMarkdown>
    </article>
  );
}
