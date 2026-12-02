import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeMode = "dark" | "light";
export type MobileView = "reader" | "visualizer";

export interface SimPresetTrigger {
  chapterId: string;
  presetId: string;
  nonce: number;
}

interface HandbookState {
  theme: ThemeMode;
  activeChapterId: string;
  activeSectionId: string | null;
  completedChapters: Record<string, boolean>;
  masteredCards: Record<string, boolean>;
  splitRatio: number;
  sidebarOpen: boolean;
  rightPaneOpen: boolean;
  mobileView: MobileView;
  searchOpen: boolean;
  bridgeOpen: boolean;
  bridgeConnected: boolean;
  simPreset: SimPresetTrigger | null;

  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  selectChapter: (id: string) => void;
  setActiveSection: (id: string | null) => void;
  toggleComplete: (id: string) => void;
  toggleMasteredCard: (cardId: string) => void;
  setSplitRatio: (ratio: number) => void;
  setSidebarOpen: (open: boolean) => void;
  setRightPaneOpen: (open: boolean) => void;
  setMobileView: (view: MobileView) => void;
  setSearchOpen: (open: boolean) => void;
  setBridgeOpen: (open: boolean) => void;
  setBridgeConnected: (connected: boolean) => void;
  applySimPreset: (chapterId: string, presetId: string) => void;
}

const VALID_IDS = new Set(["m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7"]);
let presetNonce = 0;

export function getHashChapterId(): string | null {
  if (typeof window === "undefined") return null;
  const h = window.location.hash.replace(/^#/, "").toLowerCase();
  return VALID_IDS.has(h) ? h : null;
}

function initialChapterFromHash(): string {
  return getHashChapterId() ?? "m0";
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
      masteredCards: {},
      splitRatio: 56,
      sidebarOpen: initialSidebarOpen(),
      rightPaneOpen: true,
      mobileView: "reader",
      searchOpen: false,
      bridgeOpen: false,
      bridgeConnected: false,
      simPreset: null,

      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set((s) => ({ theme: s.theme === "dark" ? "light" : "dark" })),
      selectChapter: (id) => {
        const nextId = VALID_IDS.has(id) ? id : "m0";
        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", `#${nextId}`);
        }
        set({ activeChapterId: nextId, activeSectionId: null, simPreset: null });
      },
      setActiveSection: (activeSectionId) => set({ activeSectionId }),
      toggleComplete: (id) =>
        set((s) => ({
          completedChapters: {
            ...s.completedChapters,
            [id]: !s.completedChapters[id],
          },
        })),
      toggleMasteredCard: (cardId) =>
        set((s) => ({
          masteredCards: {
            ...s.masteredCards,
            [cardId]: !s.masteredCards[cardId],
          },
        })),
      setSplitRatio: (ratio) => {
        if (!Number.isFinite(ratio)) return;
        set({ splitRatio: Math.min(72, Math.max(35, Math.round(ratio))) });
      },
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      setRightPaneOpen: (rightPaneOpen) => set({ rightPaneOpen }),
      setMobileView: (mobileView) => set({ mobileView }),
      setSearchOpen: (searchOpen) => set({ searchOpen }),
      setBridgeOpen: (bridgeOpen) => set({ bridgeOpen }),
      setBridgeConnected: (bridgeConnected) => set({ bridgeConnected }),
      applySimPreset: (chapterId, presetId) =>
        set({ simPreset: { chapterId, presetId, nonce: ++presetNonce } }),
    }),
    {
      name: "ai-infra-visualizer-v1",
      merge: (persisted, current) => {
        const merged = { ...current, ...(persisted as Partial<HandbookState>) };
        const hashId = getHashChapterId();
        if (hashId) {
          merged.activeChapterId = hashId;
        }
        return merged;
      },
      partialize: (s) => ({
        theme: s.theme,
        activeChapterId: s.activeChapterId,
        completedChapters: s.completedChapters,
        masteredCards: s.masteredCards,
        splitRatio: s.splitRatio,
        sidebarOpen: s.sidebarOpen,
        rightPaneOpen: s.rightPaneOpen,
      }),
    },
  ),
);
