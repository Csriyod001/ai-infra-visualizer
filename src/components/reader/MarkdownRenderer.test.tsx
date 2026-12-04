import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MarkdownRenderer } from "./MarkdownRenderer";

describe("MarkdownRenderer safe <br> handling & XSS protection (DEF-25)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders <br>, <br/>, <br />, and <br><br> in GFM tables as real <br> elements without literal tags", () => {
    const scrollRef = createRef<HTMLDivElement>();
    const md = [
      "| DoD | Deliverable | Notes |",
      "| :--- | :--- | :--- |",
      "| **DoD #1** | **Architecture Design Document**<br>(`labs/m6-capstone-siamshield/docs/design-doc.md`) | Line A<br/>Line B<br />Line C |",
      "| **DoD #2** | First<br><br>Third | Literal inline code: `<br>` |",
      "",
      "```html",
      "<div><br>stays literal in code fence</div>",
      "```",
    ].join("\n");

    const { container } = render(
      <MarkdownRenderer chapterId="m6" content={md} scrollContainerRef={scrollRef} />,
    );

    const cells = Array.from(container.querySelectorAll("td"));
    expect(cells.length).toBe(6);

    // Cell 1: **Architecture Design Document**<br>(`...`)
    expect(cells[1].querySelectorAll("br").length).toBe(1);
    expect(cells[1].textContent).not.toContain("<br");

    // Cell 2: Line A<br/>Line B<br />Line C
    expect(cells[2].querySelectorAll("br").length).toBe(2);
    expect(cells[2].textContent).not.toContain("<br");

    // Cell 4: First<br><br>Third
    expect(cells[4].querySelectorAll("br").length).toBe(2);
    expect(cells[4].textContent).not.toContain("<br");

    // Cell 5: inline code `<br>` stays literal text inside <code>
    expect(cells[5].querySelectorAll("br").length).toBe(0);
    expect(cells[5].querySelector("code")?.textContent).toBe("<br>");

    // Fenced code block stays untouched
    expect(container.querySelector("pre")?.textContent).toContain("<br>stays literal in code fence");
  });

  it("keeps arbitrary HTML and XSS payloads completely inert", () => {
    const scrollRef = createRef<HTMLDivElement>();
    const md = [
      "| Payload | Test |",
      "| :--- | :--- |",
      '| `<br>` | <script>alert(1)</script><img src=x onerror=alert(1)><br onclick="alert(1)"> |',
    ].join("\n");

    const { container } = render(
      <MarkdownRenderer chapterId="m6" content={md} scrollContainerRef={scrollRef} />,
    );

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[onclick]")).toBeNull();
    expect(container.querySelector("td br")).toBeNull();
  });

  it("handles uppercase <BR />, <br> inside <th> and <strong>, and preserves non-br tags like <THAI_ID_REDACTED> as literal text", () => {
    const scrollRef = createRef<HTMLDivElement>();
    const md = [
      "| Header<BR />Sub | Notes |",
      "| :--- | :--- |",
      "| **Bold Line 1<br>Bold Line 2** | Masked<br><THAI_ID_REDACTED> |",
    ].join("\n");

    const { container } = render(
      <MarkdownRenderer chapterId="m6" content={md} scrollContainerRef={scrollRef} />,
    );

    const th = container.querySelector("th");
    expect(th?.querySelectorAll("br").length).toBe(1);
    expect(th?.textContent).not.toContain("<BR");

    const cells = Array.from(container.querySelectorAll("td"));
    expect(cells[0].querySelectorAll("strong br").length).toBe(1);
    expect(cells[1].querySelectorAll("br").length).toBe(1);
    expect(cells[1].textContent).toContain("<THAI_ID_REDACTED>");
    expect(cells[1].querySelector("thai_id_redacted")).toBeNull();
  });

  it("renders standalone single-line $$...$$ display math as .katex-display", () => {
    const scrollRef = createRef<HTMLDivElement>();
    const md = [
      "$$\\text{TTFT}_{\\text{total}} = T_{\\text{gateway}} + T_{\\text{redis}} + T_{\\text{prefill}}$$",
    ].join("\n");

    const { container } = render(
      <MarkdownRenderer chapterId="m6" content={md} scrollContainerRef={scrollRef} />,
    );

    expect(container.querySelector(".katex-display")).not.toBeNull();
  });
});
