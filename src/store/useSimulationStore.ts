import { create } from "zustand";
import type { SimulationSession, TracePlane, TraceSandboxConfig } from "@/engine/traceSchema";

export type PlaybackSpeed = 0.5 | 1 | 2;
export type WorkbenchMode = "offline" | "python-bridge" | "live-tap";
export type BridgeTraceStatus = "idle" | "loading" | "ready" | "error";

const DEFAULT_VISIBLE_PLANES: Record<TracePlane, boolean> = {
  data: true,
  control: true,
  security: true,
  telemetry: true,
};

interface SimulationState {
  session: SimulationSession | null;
  scenarioByChapter: Record<string, string>;
  sandboxByChapter: Record<string, TraceSandboxConfig>;
  autoPlayPending: boolean;
  currentStep: number;
  isPlaying: boolean;
  speed: PlaybackSpeed;
  visiblePlanes: Record<TracePlane, boolean>;
  selectedNodeId: string | null;
  workbenchMode: WorkbenchMode;
  bridgeTraceStatus: BridgeTraceStatus;
  bridgeTraceError: string | null;

  loadSession: (session: SimulationSession) => void;
  replaceSessionInPlace: (session: SimulationSession) => void;
  setChapterScenario: (chapterId: string, scenarioId: string) => void;
  startChapterScenario: (chapterId: string, scenarioId: string) => void;
  updateSandboxConfig: (chapterId: string, patch: Partial<TraceSandboxConfig>) => void;
  resetSandboxConfig: (chapterId: string) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  stepForward: () => void;
  stepBack: () => void;
  seekStep: (step: number) => void;
  reset: () => void;
  setSpeed: (speed: PlaybackSpeed) => void;
  togglePlane: (plane: TracePlane) => void;
  setSelectedNodeId: (id: string | null) => void;
  setWorkbenchMode: (mode: WorkbenchMode) => void;
  setBridgeTraceStatus: (status: BridgeTraceStatus, error?: string | null) => void;
}

export const useSimulationStore = create<SimulationState>((set) => ({
  session: null,
  scenarioByChapter: {
    m0: "m0-16gb-safe",
    m1: "m1-bounded-429-vs-zombie",
    m2: "m2-3tier-probes",
    m3: "m3-prefix-hash-chain",
    m4: "m4-happy-path",
    m5: "m5-inc-2026-1111",
    m6: "m6-perfect-storm",
    m7: "m7-kueue-borrow-preempt",
  },
  sandboxByChapter: {},
  autoPlayPending: false,
  currentStep: 0,
  isPlaying: false,
  speed: 1,
  visiblePlanes: { ...DEFAULT_VISIBLE_PLANES },
  selectedNodeId: null,
  workbenchMode: "offline",
  bridgeTraceStatus: "idle",
  bridgeTraceError: null,

  loadSession: (session) =>
    set((s) => ({
      session,
      currentStep: 0,
      isPlaying: s.autoPlayPending,
      autoPlayPending: false,
      scenarioByChapter: {
        ...s.scenarioByChapter,
        [session.chapterId]: session.scenarioId,
      },
    })),

  replaceSessionInPlace: (session) =>
    set((s) => {
      const maxStep = Math.max(0, session.events.length - 1);
      return {
        session,
        currentStep: Math.min(s.currentStep, maxStep),
        scenarioByChapter: {
          ...s.scenarioByChapter,
          [session.chapterId]: session.scenarioId,
        },
      };
    }),

  setChapterScenario: (chapterId, scenarioId) =>
    set((s) => ({
      scenarioByChapter: {
        ...s.scenarioByChapter,
        [chapterId]: scenarioId,
      },
      currentStep: 0,
      isPlaying: false,
      autoPlayPending: false,
    })),

  startChapterScenario: (chapterId, scenarioId) =>
    set((s) => ({
      scenarioByChapter: {
        ...s.scenarioByChapter,
        [chapterId]: scenarioId,
      },
      currentStep: 0,
      isPlaying: true,
      autoPlayPending: true,
    })),

  updateSandboxConfig: (chapterId, patch) =>
    set((s) => ({
      sandboxByChapter: {
        ...s.sandboxByChapter,
        [chapterId]: {
          ...(s.sandboxByChapter[chapterId] ?? {}),
          ...patch,
        },
      },
    })),

  resetSandboxConfig: (chapterId) =>
    set((s) => {
      const next = { ...s.sandboxByChapter };
      delete next[chapterId];
      return { sandboxByChapter: next };
    }),

  play: () =>
    set((s) => {
      const maxStep = Math.max(0, (s.session?.events.length ?? 1) - 1);
      if (s.currentStep >= maxStep) {
        return { currentStep: 0, isPlaying: true };
      }
      return { isPlaying: true };
    }),

  pause: () => set({ isPlaying: false }),

  togglePlay: () =>
    set((s) => {
      if (s.isPlaying) return { isPlaying: false };
      const maxStep = Math.max(0, (s.session?.events.length ?? 1) - 1);
      return {
        currentStep: s.currentStep >= maxStep ? 0 : s.currentStep,
        isPlaying: true,
      };
    }),

  stepForward: () =>
    set((s) => {
      const total = s.session?.events.length ?? 0;
      if (total <= 1) return { currentStep: 0, isPlaying: false };
      const next = Math.min(total - 1, s.currentStep + 1);
      return {
        currentStep: next,
        isPlaying: next >= total - 1 ? false : s.isPlaying,
      };
    }),

  stepBack: () =>
    set((s) => ({
      currentStep: Math.max(0, s.currentStep - 1),
      isPlaying: false,
    })),

  seekStep: (step) =>
    set((s) => {
      const total = s.session?.events.length ?? 0;
      const maxStep = Math.max(0, total - 1);
      const clamped = Number.isFinite(step) ? Math.max(0, Math.min(maxStep, Math.trunc(step))) : 0;
      return {
        currentStep: clamped,
        isPlaying: clamped >= maxStep ? false : s.isPlaying,
      };
    }),

  reset: () => set({ currentStep: 0, isPlaying: false }),

  setSpeed: (speed) => set({ speed }),

  togglePlane: (plane) =>
    set((s) => ({
      visiblePlanes: {
        ...s.visiblePlanes,
        [plane]: !s.visiblePlanes[plane],
      },
    })),

  setSelectedNodeId: (selectedNodeId) => set({ selectedNodeId }),
  setWorkbenchMode: (workbenchMode) =>
    set({
      workbenchMode,
      bridgeTraceStatus: "idle",
      bridgeTraceError: null,
    }),
  setBridgeTraceStatus: (bridgeTraceStatus, error = null) =>
    set({
      bridgeTraceStatus,
      bridgeTraceError: error ?? null,
    }),
}));
