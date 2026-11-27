import { useMemo } from "react";
import { CheckCircle2, Circle, X } from "lucide-react";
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

  const closeOnMobile = () => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  return (
    <>
      {/* Mobile Drawer Backdrop */}
      <button
        type="button"
        aria-label="Close navigation drawer"
        onClick={() => setSidebarOpen(false)}
        className="fixed inset-0 top-14 z-30 bg-black/50 backdrop-blur-[1px] lg:hidden"
      />

      <aside
        aria-label="Handbook curriculum navigation"
        className="fixed inset-y-0 top-14 left-0 z-40 flex h-[calc(100vh-3.5rem)] w-72 shrink-0 flex-col border-r border-border bg-card shadow-2xl lg:static lg:z-auto lg:h-full lg:shadow-none"
      >
        <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Curriculum Modules (M0–M6)
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden"
            aria-label="Close chapter sidebar"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-2.5">
          <nav aria-label="Handbook chapters" className="space-y-1.5">
            {CHAPTER_META.map((ch) => {
              const active = ch.id === activeChapterId;
              const done = !!completedChapters[ch.id];
              return (
                <div
                  key={ch.id}
                  className={`flex items-start gap-2 rounded-xl border p-2.5 transition-colors ${
                    active
                      ? "border-primary bg-[var(--tone-cyan-bg)]"
                      : "border-transparent bg-secondary/60 hover:border-border"
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`complete-${ch.id}`}
                    onClick={() => toggleComplete(ch.id)}
                    aria-pressed={done}
                    aria-label={`Mark ${ch.code} complete`}
                    className="mt-0.5 shrink-0 rounded-sm text-muted-foreground hover:text-[var(--tone-emerald)]"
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
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`text-[11px] font-bold ${
                          active ? "text-[var(--tone-cyan)]" : "text-muted-foreground"
                        }`}
                      >
                        {ch.code}
                      </span>
                      <span className="truncate text-[10px] text-muted-foreground">{ch.weeks}</span>
                    </div>
                    <div className="mt-0.5 text-xs font-semibold leading-snug text-foreground">
                      {ch.shortTitle}
                    </div>
                  </button>
                </div>
              );
            })}
          </nav>

          {/* Live On-This-Page ToC */}
          <div className="border-t border-border pt-3">
            <div className="px-2 pb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              On This Page ({activeChapter.code})
            </div>
            <ul className="space-y-1">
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
                      className={`w-full rounded-lg px-2 py-1.5 text-left text-xs leading-snug transition-colors ${
                        h.level === 3 ? "pl-4 text-[11px]" : "font-medium"
                      } ${
                        isCurrent
                          ? "bg-[var(--tone-cyan-bg)] font-semibold text-[var(--tone-cyan)]"
                          : "text-muted-foreground hover:bg-secondary hover:text-foreground"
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
      </aside>
    </>
  );
}
