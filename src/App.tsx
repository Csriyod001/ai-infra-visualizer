import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig } from "motion/react";
import { getCachedChapterContent, loadChapterContent } from "@/lib/chapterLoader";
import { getHashChapterId, useHandbookStore } from "@/store/useHandbookStore";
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

  const [loadedChapter, setLoadedChapter] = useState<{ chapterId: string; content: string }>(() => ({
    chapterId: activeChapterId,
    content: getCachedChapterContent(activeChapterId) ?? "",
  }));
  const chapterContent = loadedChapter.chapterId === activeChapterId ? loadedChapter.content : "";
  const readerScrollRef = useRef<HTMLDivElement>(null);
  const pendingHeadingRef = useRef<string | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const suppressScrollSyncUntilRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // Ensure mobile viewports (< 1024px) start and transition with sidebar drawer closed
  useEffect(() => {
    if (window.innerWidth < 1024 && useHandbookStore.getState().sidebarOpen) {
      setSidebarOpen(false);
    }
    const mq = window.matchMedia?.("(max-width: 1023px)");
    if (!mq) return;
    const onViewportChange = (e: MediaQueryListEvent) => {
      if (e.matches && useHandbookStore.getState().sidebarOpen) {
        setSidebarOpen(false);
      }
    };
    mq.addEventListener?.("change", onViewportChange);
    return () => mq.removeEventListener?.("change", onViewportChange);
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

  // Sync URL hash changes (deep-links / browser Back & Forward)
  useEffect(() => {
    const onHashChange = () => {
      const hashId = getHashChapterId();
      if (hashId && hashId !== useHandbookStore.getState().activeChapterId) {
        selectChapter(hashId);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [selectChapter]);

  // Lazy-load chapter markdown content
  useEffect(() => {
    const cached = getCachedChapterContent(activeChapterId);
    if (cached !== null) {
      setLoadedChapter({ chapterId: activeChapterId, content: cached });
      return;
    }
    let cancelled = false;
    loadChapterContent(activeChapterId)
      .then((text) => {
        if (!cancelled) setLoadedChapter({ chapterId: activeChapterId, content: text });
      })
      .catch(() => {
        if (!cancelled) setLoadedChapter({ chapterId: activeChapterId, content: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [activeChapterId]);

  const scrollToHeading = useCallback(
    (headingId: string) => {
      suppressScrollSyncUntilRef.current = Date.now() + 800;
      setActiveSection(headingId);
      setMobileView("reader");
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = window.setTimeout(() => {
        const container = readerScrollRef.current;
        if (!container) return;
        const target = container.querySelector<HTMLElement>(`#${CSS.escape(headingId)}`);
        target?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    },
    [setActiveSection, setMobileView],
  );

  // Fulfill pending search-result heading jumps reliably after lazy chapter content loads
  useEffect(() => {
    const pending = pendingHeadingRef.current;
    if (!pending || !chapterContent) return;
    pendingHeadingRef.current = null;
    scrollToHeading(pending);
  }, [chapterContent, activeChapterId, scrollToHeading]);

  const handleSearchSelect = useCallback(
    (chapterId: string, headingId: string | null) => {
      if (chapterId !== activeChapterId) {
        pendingHeadingRef.current = headingId;
        selectChapter(chapterId);
      } else if (headingId) {
        scrollToHeading(headingId);
      }
    },
    [activeChapterId, selectChapter, scrollToHeading],
  );

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex h-screen h-dvh w-full max-w-full flex-col overflow-hidden bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground"
      >
        ข้ามไปยังเนื้อหาหลัก
      </a>

      <TopBar />

      <main id="main-content" className="relative flex min-h-0 flex-1 overflow-hidden">
        <AnimatePresence>
          {sidebarOpen && (
            <ChapterSidebar
              key="chapter-sidebar"
              chapterContent={chapterContent}
              onJumpToHeading={scrollToHeading}
            />
          )}
        </AnimatePresence>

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
                  suppressScrollSyncUntilRef={suppressScrollSyncUntilRef}
                />
              ) : (
                <div className="mx-auto max-w-[72ch] py-12 text-center text-sm text-muted-foreground">
                  กำลังโหลดเนื้อหาบทเรียน…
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
    </MotionConfig>
  );
}
