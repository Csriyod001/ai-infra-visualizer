import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeMode = "dark" | "light";
export type MobileView = "reader" | "visualizer";

interface HandbookState {
  theme: ThemeMode;
  activeChapterId: string;
  activeSectionId: string | null;
  completedChapters: Record<string, boolean>;
  splitRatio: number;
  sidebarOpen: boolean;
  rightPaneOpen: boolean;
  mobileView: MobileView;
  searchOpen: boolean;

  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  selectChapter: (id: string) => void;
  setActiveSection: (id: string | null) => void;
  toggleComplete: (id: string) => void;
  setSplitRatio: (ratio: number) => void;
  setSidebarOpen: (open: boolean) => void;
  setRightPaneOpen: (open: boolean) => void;
  setMobileView: (view: MobileView) => void;
  setSearchOpen: (open: boolean) => void;
}

const VALID_IDS = new Set(["m0", "m1", "m2", "m3", "m4", "m5", "m6"]);

function initialChapterFromHash(): string {
  if (typeof window === "undefined") return "m0";
  const h = window.location.hash.replace(/^#/, "").toLowerCase();
  return VALID_IDS.has(h) ? h : "m0";
}

function initialSidebarOpen(): boolean {
  if (typeof window === "undefined") return true;
  return window.innerWidth >= 1024;
}

export const useHandbookStore = create<HandbookState>()(
  persist(
    (set) => ({
      theme: "dark",
      activeChapterId: initialChapterFromHash(),
      activeSectionId: null,
      completedChapters: {},
      splitRatio: 56,
      sidebarOpen: initialSidebarOpen(),
      rightPaneOpen: true,
      mobileView: "reader",
      searchOpen: false,

      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set((s) => ({ theme: s.theme === "dark" ? "light" : "dark" })),
      selectChapter: (id) => {
        const nextId = VALID_IDS.has(id) ? id : "m0";
        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", `#${nextId}`);
        }
        set({ activeChapterId: nextId, activeSectionId: null });
      },
      setActiveSection: (activeSectionId) => set({ activeSectionId }),
      toggleComplete: (id) =>
        set((s) => ({
          completedChapters: {
            ...s.completedChapters,
            [id]: !s.completedChapters[id],
          },
        })),
      setSplitRatio: (ratio) => set({ splitRatio: Math.min(72, Math.max(35, Math.round(ratio))) }),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      setRightPaneOpen: (rightPaneOpen) => set({ rightPaneOpen }),
      setMobileView: (mobileView) => set({ mobileView }),
      setSearchOpen: (searchOpen) => set({ searchOpen }),
    }),
    {
      name: "ai-infra-visualizer-v1",
      partialize: (s) => ({
        theme: s.theme,
        activeChapterId: s.activeChapterId,
        completedChapters: s.completedChapters,
        splitRatio: s.splitRatio,
        sidebarOpen: s.sidebarOpen,
        rightPaneOpen: s.rightPaneOpen,
      }),
    },
  ),
);
