import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { getCachedChapterContent, loadChapterContent } from "@/lib/chapterLoader";
import { useHandbookStore } from "@/store/useHandbookStore";
import { TopBar } from "@/components/layout/TopBar";
import { ChapterSidebar } from "@/components/layout/ChapterSidebar";
import { ResizableSplitPane } from "@/components/layout/ResizableSplitPane";
import { SearchModal } from "@/components/layout/SearchModal";
import { MarkdownRenderer } from "@/components/reader/MarkdownRenderer";
import { VisualizerStage } from "@/components/visualizer/VisualizerStage";

const LiveBridgeModal = lazy(() => import("@/components/bridge/LiveBridgeModal"));

export default function App() {
  const theme = useHandbookStore((s) => s.theme);
  const activeChapterId = useHandbookStore((s) => s.activeChapterId);
  const sidebarOpen = useHandbookStore((s) => s.sidebarOpen);
  const bridgeOpen = useHandbookStore((s) => s.bridgeOpen);
  const setSidebarOpen = useHandbookStore((s) => s.setSidebarOpen);
  const selectChapter = useHandbookStore((s) => s.selectChapter);
  const setActiveSection = useHandbookStore((s) => s.setActiveSection);
  const setMobileView = useHandbookStore((s) => s.setMobileView);

  const [chapterContent, setChapterContent] = useState<string>(
    () => getCachedChapterContent(activeChapterId) ?? "",
  );
  const readerScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // Ensure mobile viewports (< 1024px) start with sidebar drawer closed
  useEffect(() => {
    if (window.innerWidth < 1024 && useHandbookStore.getState().sidebarOpen) {
      setSidebarOpen(false);
    }
  }, [setSidebarOpen]);

  // Close mobile drawer on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && sidebarOpen && window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen, setSidebarOpen]);

  // Lazy-load chapter markdown content
  useEffect(() => {
    const cached = getCachedChapterContent(activeChapterId);
    if (cached !== null) {
      setChapterContent(cached);
      return;
    }
    let cancelled = false;
    loadChapterContent(activeChapterId).then((text) => {
      if (!cancelled) setChapterContent(text);
    });
    return () => {
      cancelled = true;
    };
  }, [activeChapterId]);

  const scrollToHeading = useCallback(
    (headingId: string) => {
      setActiveSection(headingId);
      setMobileView("reader");
      window.setTimeout(() => {
        const container = readerScrollRef.current;
        if (!container) return;
        const target = container.querySelector<HTMLElement>(`#${CSS.escape(headingId)}`);
        target?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    },
    [setActiveSection, setMobileView],
  );

  const handleSearchSelect = useCallback(
    (chapterId: string, headingId: string | null) => {
      if (chapterId !== activeChapterId) {
        selectChapter(chapterId);
      }
      if (headingId) {
        window.setTimeout(() => scrollToHeading(headingId), 120);
      }
    },
    [activeChapterId, selectChapter, scrollToHeading],
  );

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground"
      >
        ข้ามไปยังเนื้อหาหลัก
      </a>

      <TopBar />

      <main id="main-content" className="relative flex min-h-0 flex-1 overflow-hidden">
        {sidebarOpen && (
          <ChapterSidebar
            chapterContent={chapterContent}
            onJumpToHeading={scrollToHeading}
          />
        )}

        <ResizableSplitPane
          left={
            <div
              ref={readerScrollRef}
              data-testid="reader-pane"
              className="h-full w-full overflow-y-auto px-4 py-5 sm:px-8 sm:py-6"
            >
              {chapterContent ? (
                <MarkdownRenderer
                  chapterId={activeChapterId}
                  content={chapterContent}
                  scrollContainerRef={readerScrollRef}
                />
              ) : (
                <div className="mx-auto max-w-[72ch] py-12 text-center text-sm text-muted-foreground">
                  กำลังโหลดเนื้อหาบทเรียน...
                </div>
              )}
            </div>
          }
          right={<VisualizerStage />}
        />
      </main>

      <SearchModal onSelectResult={handleSearchSelect} />
      {bridgeOpen && (
        <Suspense fallback={null}>
          <LiveBridgeModal />
        </Suspense>
      )}
    </div>
  );
}
