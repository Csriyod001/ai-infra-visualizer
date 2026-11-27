import { expect, test } from "@playwright/test";

test("phase 2 all 7 interactive simulators M0-M6 + reader + topology + persistence", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/");

  // M0: RAM Budget Planner
  await page.getByTestId("m0-preset-oom").click();
  await expect(page.getByTestId("m0-ram-status")).toContainText("OOM FREEZE");
  await page.getByTestId("m0-preset-safe").click();
  await expect(page.getByTestId("m0-ram-status")).toContainText("SAFE");

  // M1: Bounded Queue & /readyz 503
  await page.getByTestId("chapter-btn-m1").click();
  await page.getByTestId("m1-hf-toggle").click();
  await expect(page.getByTestId("m1-readyz-badge")).toContainText("503");

  // M2: KaTeX, Mermaid SVG & VRAM Simulator
  await page.getByTestId("chapter-btn-m2").click();
  await expect(page.locator(".katex").first()).toBeVisible();
  await expect(page.locator('[data-testid="mermaid-diagram"] svg').first()).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("preset-llama-fp16").click();
  await expect(page.getByTestId("vram-status-badge")).toContainText("OOM");
  await page.getByTestId("preset-qwen-awq").click();
  await expect(page.getByTestId("vram-status-badge")).toContainText("FITS GPU");

  // M3 via Search & Chapter button: PagedAttention & FinOps Break-even 27.1%
  await page.getByTestId("search-trigger").click();
  await page.getByTestId("search-input").fill("Unified Chunked Prefill");
  await page.getByTestId("search-result-item").first().click();
  await page.getByTestId("chapter-btn-m3").click();
  await expect(page.getByTestId("reader-pane")).toContainText("บทที่ 3");
  await expect(page.getByTestId("m3-breakeven")).toContainText("27.1%");

  // M4: PDPA Redaction & EPP Sheddable 429
  await page.getByTestId("chapter-btn-m4").click();
  await expect(page.getByTestId("m4-pdpa-output")).toContainText("<THAI_ID_REDACTED>");
  await page.getByTestId("m4-crit-sheddable").click();
  await expect(page.getByTestId("m4-epp-winner")).toContainText("vllm-secondary-svc");

  // M5: KEDA 3 replicas & INC-2026-1111
  await page.getByTestId("chapter-btn-m5").click();
  await expect(page.getByTestId("m5-keda-replicas")).toContainText("3 replicas");

  // M6: SiamShield Perfect Storm & 5-DoD Auto-Fail
  await page.getByTestId("chapter-btn-m6").click();
  await page.getByTestId("m6-perfect-storm").click();
  await expect(page.getByTestId("m6-storm-telemetry")).toContainText("0 Leaks");
  await expect(page.getByTestId("m6-storm-telemetry")).toContainText("3 pods");
  await page.getByTestId("m6-af_pdpa").check();
  await expect(page.getByTestId("m6-dod-verdict")).toContainText("AUTO-FAIL");

  // Topology tab & Theme toggle & Persistence
  await page.getByTestId("stage-tab-topology").click();
  await expect(page.locator(".react-flow__node")).toHaveCount(4);

  const html = page.locator("html");
  await expect(html).toHaveClass(/dark/);
  await page.getByTestId("theme-toggle").click();
  await expect(html).not.toHaveClass(/dark/);

  await page.getByTestId("complete-m0").click();
  await page.reload();
  await expect(page.locator("header")).toContainText("1/7 Done");

  expect(errors).toEqual([]);
});
