import { useMemo } from "react";
import { CheckCircle2, Circle, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Button } from "@/components/ui/button";
import { extractHeadings } from "@/lib/markdown";
import { CHAPTER_META, getChapterMetaById, prefetchChapter } from "@/lib/chapterLoader";
import { useHandbookStore } from "@/store/useHandbookStore";

interface ChapterSidebarProps {
  chapterContent: string;
  onJumpToHeading: (headingId: string) => void;
}

export function ChapterSidebar({ chapterContent, onJumpToHeading }: ChapterSidebarProps) {
  const activeChapterId = useHandbookStore((s) => s.activeChapterId);
  const activeSectionId = useHandbookStore((s) => s.activeSectionId);
  const completedChapters = useHandbookStore((s) => s.completedChapters);
  const selectChapter = useHandbookStore((s) => s.selectChapter);
  const toggleComplete = useHandbookStore((s) => s.toggleComplete);
  const setSidebarOpen = useHandbookStore((s) => s.setSidebarOpen);

  const activeChapter = getChapterMetaById(activeChapterId);
  const headings = useMemo(() => extractHeadings(chapterContent), [chapterContent]);
  const reducedMotion = useReducedMotion();
  const isMobileViewport = typeof window !== "undefined" && window.innerWidth < 1024;

  const closeOnMobile = () => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  return (
    <>
      {/* Mobile Drawer Backdrop */}
      <motion.button
        type="button"
        aria-label="Close navigation drawer"
        onClick={() => setSidebarOpen(false)}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reducedMotion ? 0.01 : 0.18 }}
        className="fixed inset-0 top-14 z-30 bg-black/55 lg:hidden"
      />

      <motion.aside
        aria-label="Handbook curriculum navigation"
        initial={isMobileViewport && !reducedMotion ? { x: "-100%" } : { opacity: 0 }}
        animate={isMobileViewport && !reducedMotion ? { x: 0 } : { opacity: 1 }}
        exit={isMobileViewport && !reducedMotion ? { x: "-100%" } : { opacity: 0 }}
        transition={
          isMobileViewport && !reducedMotion
            ? { type: "spring", stiffness: 320, damping: 32 }
            : { duration: reducedMotion ? 0.01 : 0.15 }
        }
        className="fixed inset-y-0 top-14 left-0 z-40 flex h-[calc(100dvh-3.5rem)] w-72 shrink-0 flex-col border-r border-border bg-card shadow-xl lg:static lg:z-auto lg:h-full lg:w-64 lg:shadow-none"
      >
        <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
          <span className="text-xs font-semibold text-muted-foreground">
            Curriculum (M0–M7)
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setSidebarOpen(false)}
            className="size-10 lg:hidden"
            aria-label="Close chapter sidebar"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-2 py-2.5">
          <nav aria-label="Handbook chapters" className="space-y-0.5">
            {CHAPTER_META.map((ch) => {
              const active = ch.id === activeChapterId;
              const done = !!completedChapters[ch.id];
              return (
                <div
                  key={ch.id}
                  className={`relative flex min-h-[40px] items-start gap-1.5 rounded-[var(--radius-control)] px-2 py-2 transition-colors duration-150 ${
                    active ? "bg-surface-active" : "hover:bg-secondary/70"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="active-chapter-indicator"
                      transition={{ type: "spring", stiffness: 450, damping: 34, mass: 0.8 }}
                      aria-hidden="true"
                      className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-primary"
                    />
                  )}

                  <button
                    type="button"
                    data-testid={`complete-${ch.id}`}
                    onClick={() => toggleComplete(ch.id)}
                    aria-pressed={done}
                    aria-label={`Mark ${ch.code} complete`}
                    className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted-foreground transition-colors hover:bg-secondary hover:text-[var(--tone-emerald)] sm:size-7"
                  >
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--tone-emerald)]" aria-hidden="true" />
                    ) : (
                      <Circle className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid={`chapter-btn-${ch.id}`}
                    aria-current={active ? "page" : undefined}
                    onPointerEnter={() => prefetchChapter(ch.id)}
                    onFocus={() => prefetchChapter(ch.id)}
                    onClick={() => {
                      selectChapter(ch.id);
                      closeOnMobile();
                    }}
                    className="min-h-10 min-w-0 flex-1 cursor-pointer py-1 text-left sm:min-h-0 sm:py-0"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`font-mono text-[11px] font-bold ${
                          active ? "text-primary" : "text-muted-foreground"
                        }`}
                      >
                        {ch.code}
                      </span>
                      <span className="truncate text-[10px] text-muted-foreground">{ch.weeks}</span>
                    </div>
                    <div
                      className={`mt-0.5 text-xs leading-snug ${
                        active ? "font-semibold text-foreground" : "font-medium text-foreground/90"
                      }`}
                    >
                      {ch.shortTitle}
                    </div>
                  </button>
                </div>
              );
            })}
          </nav>

          {/* Live On-This-Page ToC */}
          <div className="border-t border-border pt-3">
            <div className="px-2 pb-2 text-xs font-semibold text-muted-foreground">
              On This Page ({activeChapter.code})
            </div>
            <ul className="ml-2 space-y-0.5 border-l border-border">
              {headings.map((h) => {
                const isCurrent = activeSectionId === h.id;
                return (
                  <li key={h.id}>
                    <button
                      type="button"
                      data-testid="toc-item"
                      onClick={() => {
                        onJumpToHeading(h.id);
                        closeOnMobile();
                      }}
                      className={`-ml-px flex min-h-10 w-full cursor-pointer items-center border-l-2 py-1.5 pr-2 text-left text-xs leading-snug transition-colors duration-150 lg:min-h-7 ${
                        h.level === 3 ? "pl-4 text-[11px]" : "pl-2.5 font-medium"
                      } ${
                        isCurrent
                          ? "border-primary bg-surface-active/60 font-semibold text-primary"
                          : "border-transparent text-muted-foreground hover:border-border-strong hover:text-foreground"
                      }`}
                    >
                      {h.text}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="border-t border-border px-3.5 py-2 font-mono text-[11px] tabular-nums text-muted-foreground">
          SSOT {CHAPTER_META.length}/{CHAPTER_META.length} · Read-only
        </div>
      </motion.aside>
    </>
  );
}
