import { useMemo } from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { extractHeadings } from "@/lib/markdown";
import { CHAPTER_REGISTRY, getChapterById } from "@/lib/ssot";
import { useHandbookStore } from "@/store/useHandbookStore";

interface ChapterSidebarProps {
  onJumpToHeading: (headingId: string) => void;
}

export function ChapterSidebar({ onJumpToHeading }: ChapterSidebarProps) {
  const activeChapterId = useHandbookStore((s) => s.activeChapterId);
  const activeSectionId = useHandbookStore((s) => s.activeSectionId);
  const completedChapters = useHandbookStore((s) => s.completedChapters);
  const selectChapter = useHandbookStore((s) => s.selectChapter);
  const toggleComplete = useHandbookStore((s) => s.toggleComplete);

  const activeChapter = getChapterById(activeChapterId);
  const headings = useMemo(() => extractHeadings(activeChapter.content), [activeChapter.content]);

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--card)]">
      <div className="border-b border-[var(--border)] px-3.5 py-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
          Curriculum Modules (M0–M6)
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-5">
        <nav aria-label="Handbook chapters" className="space-y-1.5">
          {CHAPTER_REGISTRY.map((ch) => {
            const active = ch.id === activeChapterId;
            const done = !!completedChapters[ch.id];
            return (
              <div
                key={ch.id}
                className={`flex items-start gap-2 rounded-xl border p-2.5 transition-colors ${
                  active
                    ? "border-[var(--primary)] bg-[var(--primary)]/10"
                    : "border-transparent bg-[var(--elevated)]/60 hover:border-[var(--border)]"
                }`}
              >
                <button
                  type="button"
                  data-testid={`complete-${ch.id}`}
                  onClick={() => toggleComplete(ch.id)}
                  className="mt-0.5 shrink-0 text-[var(--muted)] hover:text-emerald-400"
                  aria-label={`Mark ${ch.code} complete`}
                >
                  {done ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Circle className="h-4 w-4" />
                  )}
                </button>

                <button
                  type="button"
                  data-testid={`chapter-btn-${ch.id}`}
                  onClick={() => selectChapter(ch.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className={`text-[11px] font-bold ${active ? "text-[var(--primary)]" : "text-[var(--muted)]"}`}>
                      {ch.code}
                    </span>
                    <span className="truncate text-[10px] text-[var(--muted)]">{ch.weeks}</span>
                  </div>
                  <div className="mt-0.5 text-xs font-semibold leading-snug text-[var(--fg)]">
                    {ch.shortTitle}
                  </div>
                </button>
              </div>
            );
          })}
        </nav>

        {/* Live On-This-Page ToC */}
        <div className="border-t border-[var(--border)] pt-3">
          <div className="px-2 pb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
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
                    onClick={() => onJumpToHeading(h.id)}
                    className={`w-full rounded-lg px-2 py-1.5 text-left text-xs leading-snug transition-colors ${
                      h.level === 3 ? "pl-4 text-[11px]" : "font-medium"
                    } ${
                      isCurrent
                        ? "bg-[var(--primary)]/15 text-[var(--primary)] font-semibold"
                        : "text-[var(--muted)] hover:bg-[var(--elevated)] hover:text-[var(--fg)]"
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
  );
}
