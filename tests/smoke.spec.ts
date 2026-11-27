import { expect, test } from "@playwright/test";

test("phase 1 dual-pane handbook, mermaid, katex, vram quick lab, search & persistence", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/");

  // 1. M0 loads with reader + ToC + React Flow topology
  await expect(page.getByTestId("reader-pane")).toContainText("บทที่ 0");
  const tocCount = await page.getByTestId("toc-item").count();
  expect(tocCount).toBeGreaterThan(2);
  await expect(page.locator(".react-flow__node")).toHaveCount(4);

  // 2. Switch to M2: verify KaTeX, Mermaid SVG, and interactive VRAM Quick Lab
  await page.getByTestId("chapter-btn-m2").click();
  await expect(page.getByTestId("reader-pane")).toContainText("บทที่ 2");
  await expect(page.locator(".katex").first()).toBeVisible();
  await expect(page.locator('[data-testid="mermaid-diagram"] svg').first()).toBeVisible({ timeout: 10_000 });

  await page.getByTestId("preset-llama-fp16").click();
  await expect(page.getByTestId("vram-status-badge")).toContainText("OOM");
  await page.getByTestId("preset-qwen-awq").click();
  await expect(page.getByTestId("vram-status-badge")).toContainText("FITS GPU");

  // 3. Click a ToC item and verify synced-section-badge updates
  const secondToc = page.getByTestId("toc-item").nth(1);
  await secondToc.click();
  await expect(page.getByTestId("synced-section-badge")).not.toHaveText("overview");

  // 4. Use Search Modal to jump to M3 (PagedAttention)
  await page.getByTestId("search-trigger").click();
  await page.getByTestId("search-input").fill("PagedAttention");
  await page.getByTestId("search-result-item").first().click();
  await expect(page.getByTestId("reader-pane")).toContainText("บทที่ 3");

  // 5. Theme toggle & completion persistence
  const html = page.locator("html");
  await expect(html).toHaveClass(/dark/);
  await page.getByTestId("theme-toggle").click();
  await expect(html).not.toHaveClass(/dark/);

  await page.getByTestId("complete-m0").click();
  await page.reload();
  await expect(page.locator("header")).toContainText("1/7 Done");

  expect(errors).toEqual([]);
});
