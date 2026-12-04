import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

const initializeMock = vi.fn();
const renderMock = vi.fn();

vi.mock("mermaid", () => ({
  default: {
    initialize: initializeMock,
    render: renderMock,
  },
}));

import { MermaidBlock } from "./MermaidBlock";
import { useHandbookStore } from "@/store/useHandbookStore";

describe("MermaidBlock security & syntax-error resilience", () => {
  afterEach(() => {
    cleanup();
    useHandbookStore.setState({ theme: "dark" });
    initializeMock.mockReset();
    renderMock.mockReset();
  });

  it("initializes Mermaid with securityLevel: strict and renders valid SVG", async () => {
    renderMock.mockResolvedValueOnce({ svg: '<svg id="mermaid-ok"><text>OK</text></svg>' });

    render(<MermaidBlock code={"flowchart LR\n  A --> B"} />);

    await waitFor(() => {
      expect(screen.getByTestId("mermaid-svg")).toBeTruthy();
    });
    expect(initializeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        securityLevel: "strict",
        suppressErrorRendering: true,
      }),
    );
  });

  it("shows explicit fallback notice and raw source on Mermaid syntax error", async () => {
    renderMock.mockRejectedValueOnce(new Error("Lexical error on line 1"));

    render(<MermaidBlock code={"flowchart BROKEN >>> ???"} />);

    await waitFor(() => {
      expect(screen.getByTestId("mermaid-fallback")).toBeTruthy();
    });
    expect(screen.getByTestId("mermaid-fallback").textContent).toContain("flowchart BROKEN >>> ???");
    expect(screen.getByTestId("mermaid-fallback").textContent).toContain("แสดงซอร์สโค้ดแทน");
  });

  it("initializes Mermaid with theme: base and clean OKLCH-aligned clusterBkg in Light Mode", async () => {
    useHandbookStore.setState({ theme: "light" });
    renderMock.mockResolvedValueOnce({ svg: '<svg id="mermaid-light"><text>Light</text></svg>' });

    render(<MermaidBlock code={"flowchart LR\n  subgraph G\n    A --> B\n  end"} />);

    await waitFor(() => {
      expect(screen.getByTestId("mermaid-svg")).toBeTruthy();
    });
    expect(initializeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        theme: "base",
        themeVariables: expect.objectContaining({
          clusterBkg: expect.stringMatching(/f8fafc$/i),
          textColor: expect.stringMatching(/0f172a$/i),
        }),
      }),
    );
  });
});
