import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useHandbookStore } from "@/store/useHandbookStore";

vi.mock("./TopologyCanvas", () => ({
  default: ({ chapterCode }: { chapterCode: string }) => (
    <div data-testid="mock-topology-canvas">Topology {chapterCode}</div>
  ),
}));

import { VisualizerStage } from "./VisualizerStage";

describe("VisualizerStage tab state preservation (DEF-27)", () => {
  let getContextSpy: ReturnType<typeof vi.spyOn> | null = null;

  beforeAll(() => {
    if (typeof globalThis.ResizeObserver === "undefined") {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    const stubCtx = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      strokeStyle: "",
      fillStyle: "",
      lineWidth: 1,
    };
    getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(stubCtx as unknown as CanvasRenderingContext2D);
  });

  afterAll(() => {
    getContextSpy?.mockRestore();
  });

  afterEach(() => {
    cleanup();
    useHandbookStore.setState({ activeChapterId: "m0", activeSectionId: null, simPreset: null });
  });

  it("preserves M2 simulator preset & switch state when switching to Topology and back to Simulator", async () => {
    useHandbookStore.setState({ activeChapterId: "m2", activeSectionId: null, simPreset: null });

    render(<VisualizerStage />);

    const rtxBtn = await screen.findByTestId("preset-rtx4050");
    fireEvent.click(rtxBtn);

    expect(screen.getByTestId("vram-status-badge").textContent).toContain("Max C=70");
    expect(document.getElementById("m2-eager-switch")?.getAttribute("data-state")).toBe("checked");

    // Switch to Topology tab (Radix Tabs activates on mouseDown/focus/click)
    const topoTab = screen.getByTestId("stage-tab-topology");
    fireEvent.mouseDown(topoTab);
    fireEvent.click(topoTab);

    await waitFor(() => {
      expect(screen.getByTestId("mock-topology-canvas")).toBeTruthy();
    });
    expect(screen.getByTestId("stage-simulator-panel").hasAttribute("hidden")).toBe(true);

    // Switch back to Simulator tab
    const simTab = screen.getByTestId("stage-tab-simulator");
    fireEvent.mouseDown(simTab);
    fireEvent.click(simTab);

    await waitFor(() => {
      expect(screen.getByTestId("stage-simulator-panel").hasAttribute("hidden")).toBe(false);
    });
    expect(screen.getByTestId("vram-status-badge").textContent).toContain("Max C=70");
    expect(document.getElementById("m2-eager-switch")?.getAttribute("data-state")).toBe("checked");
  });

  it("preserves M1 bounded-queue toggle across Topology switch and cancels rAF while hidden", async () => {
    const cancelSpy = vi.spyOn(window, "cancelAnimationFrame");
    useHandbookStore.setState({ activeChapterId: "m1", activeSectionId: null, simPreset: null });

    render(<VisualizerStage />);

    const boundedToggle = await screen.findByTestId("m1-bounded-toggle");
    expect(boundedToggle.textContent).toContain("Bounded");
    fireEvent.click(boundedToggle);
    expect(boundedToggle.textContent).toContain("Unbounded");

    const topoTab = screen.getByTestId("stage-tab-topology");
    fireEvent.mouseDown(topoTab);
    fireEvent.click(topoTab);

    await waitFor(() => {
      expect(screen.getByTestId("mock-topology-canvas")).toBeTruthy();
    });
    expect(cancelSpy).toHaveBeenCalled();

    const simTab = screen.getByTestId("stage-tab-simulator");
    fireEvent.mouseDown(simTab);
    fireEvent.click(simTab);

    await waitFor(() => {
      expect(screen.getByTestId("stage-simulator-panel").hasAttribute("hidden")).toBe(false);
    });
    expect(screen.getByTestId("m1-bounded-toggle").textContent).toContain("Unbounded");
    cancelSpy.mockRestore();
  });

  it("applies Section Preset cleanly onto the mounted simulator when triggered from Topology tab and clears stale simPreset on chapter change", async () => {
    useHandbookStore.setState({
      activeChapterId: "m2",
      activeSectionId: "22-gpu-time-slicing-4050",
      simPreset: null,
    });

    render(<VisualizerStage />);
    await screen.findByTestId("preset-rtx4050");

    // Switch to Topology tab first
    const topoTab = screen.getByTestId("stage-tab-topology");
    fireEvent.mouseDown(topoTab);
    fireEvent.click(topoTab);
    await waitFor(() => {
      expect(screen.getByTestId("mock-topology-canvas")).toBeTruthy();
    });

    // Click Section Preset: Apply from Topology tab -> switches back to Simulator AND applies RTX 4050 preset
    const applyBtn = screen.getByTestId("apply-section-preset");
    fireEvent.click(applyBtn);

    await waitFor(() => {
      expect(screen.getByTestId("stage-simulator-panel").hasAttribute("hidden")).toBe(false);
    });
    expect(screen.getByTestId("vram-status-badge").textContent).toContain("Max C=70");
    expect(document.getElementById("m2-eager-switch")?.getAttribute("data-state")).toBe("checked");

    // Switching chapter clears stale simPreset so returning to M2 starts clean instead of re-applying old preset
    useHandbookStore.getState().selectChapter("m3");
    expect(useHandbookStore.getState().simPreset).toBeNull();
  });
});
