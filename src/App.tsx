import { useCallback, useEffect, useRef } from "react";
import { getChapterById } from "@/lib/ssot";
import { useHandbookStore } from "@/store/useHandbookStore";
import { TopBar } from "@/components/layout/TopBar";
import { ChapterSidebar } from "@/components/layout/ChapterSidebar";
import { ResizableSplitPane } from "@/components/layout/ResizableSplitPane";
import { SearchModal } from "@/components/layout/SearchModal";
import { MarkdownRenderer } from "@/components/reader/MarkdownRenderer";
import { VisualizerStage } from "@/components/visualizer/VisualizerStage";

export default function App() {
  const theme = useHandbookStore((s) => s.theme);
  const activeChapterId = useHandbookStore((s) => s.activeChapterId);
  const sidebarOpen = useHandbookStore((s) => s.sidebarOpen);
  const selectChapter = useHandbookStore((s) => s.selectChapter);
  const setActiveSection = useHandbookStore((s) => s.setActiveSection);
  const setMobileView = useHandbookStore((s) => s.setMobileView);

  const readerScrollRef = useRef<HTMLDivElement>(null);
  const chapter = getChapterById(activeChapterId);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const scrollToHeading = useCallback(
    (headingId: string) => {
      setActiveSection(headingId);
      setMobileView("reader");
      window.setTimeout(() => {
        const container = readerScrollRef.current;
        if (!container) return;
        const target = container.querySelector<HTMLElement>(`#${CSS.escape(headingId)}`);
        target?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 30);
    },
    [setActiveSection, setMobileView],
  );

  const handleSearchSelect = useCallback(
    (chapterId: string, headingId: string | null) => {
      if (chapterId !== activeChapterId) {
        selectChapter(chapterId);
      }
      if (headingId) {
        window.setTimeout(() => scrollToHeading(headingId), 60);
      }
    },
    [activeChapterId, selectChapter, scrollToHeading],
  );

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--fg)]">
      <TopBar />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {sidebarOpen && <ChapterSidebar onJumpToHeading={scrollToHeading} />}

        <ResizableSplitPane
          left={
            <div
              ref={readerScrollRef}
              data-testid="reader-pane"
              className="h-full w-full overflow-y-auto px-5 py-6 sm:px-8"
            >
              <MarkdownRenderer
                chapterId={chapter.id}
                content={chapter.content}
                scrollContainerRef={readerScrollRef}
              />
            </div>
          }
          right={<VisualizerStage />}
        />
      </div>

      <SearchModal onSelectResult={handleSearchSelect} />
    </div>
  );
}
