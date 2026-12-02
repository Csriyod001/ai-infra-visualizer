import { expect, test } from "@playwright/test";

test("phase 2-3 all 8 interactive simulators M0-M7 + reader + topology + a11y + persistence", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/");

  // Verify <main> landmark & 0 orphaned inputs helper
  await expect(page.locator("main#main-content")).toBeVisible();
  const assertZeroOrphanedInputs = async () => {
    const orphaned = await page.evaluate(() =>
      Array.from(document.querySelectorAll("input, select, textarea")).filter((i) => {
        const hasId = i.id && document.querySelector(`label[for="${i.id}"]`);
        const hasAria = i.getAttribute("aria-label") || i.getAttribute("aria-labelledby");
        return !hasId && !hasAria && !i.closest("label");
      }).length,
    );
    expect(orphaned).toBe(0);
  };

  // M0: RAM Budget Planner
  await assertZeroOrphanedInputs();
  await page.getByTestId("m0-preset-oom").click();
  await expect(page.getByTestId("m0-ram-status")).toContainText("OOM FREEZE");
  await page.getByTestId("m0-preset-safe").click();
  await expect(page.getByTestId("m0-ram-status")).toContainText("SAFE");

  // M1: Bounded Queue & /readyz 503
  await page.getByTestId("chapter-btn-m1").click();
  await page.getByTestId("m1-hf-toggle").click();
  await expect(page.getByTestId("m1-readyz-badge")).toContainText("503");
  await assertZeroOrphanedInputs();

  // M2: KaTeX, Mermaid SVG & VRAM Simulator
  await page.getByTestId("chapter-btn-m2").click();
  await expect(page.locator(".katex").first()).toBeVisible();
  await expect(page.locator('[data-testid="mermaid-diagram"] svg').first()).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("preset-llama-fp16").click();
  await expect(page.getByTestId("vram-status-badge")).toContainText("OOM");
  await page.getByTestId("preset-qwen-awq").click();
  await expect(page.getByTestId("vram-status-badge")).toContainText("FITS GPU");
  await assertZeroOrphanedInputs();

  // M3 via Search Dialog (lazy-loaded chapters + Escape) & FinOps Break-even 27.1%
  await page.getByTestId("search-trigger").click();
  await page.getByTestId("search-input").fill("Unified Chunked Prefill");
  await page.getByTestId("search-result-item").first().click();
  await page.getByTestId("chapter-btn-m3").click();
  await expect(page.getByTestId("reader-pane")).toContainText("บทที่ 3");
  await expect(page.getByTestId("m3-breakeven")).toContainText("27.1%");
  await assertZeroOrphanedInputs();

  // Keyboard Escape closes Search Dialog
  await page.keyboard.press("Control+k");
  await expect(page.getByTestId("search-input")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("search-input")).toBeHidden();

  // M4: PDPA Redaction & EPP Sheddable 429
  await page.getByTestId("chapter-btn-m4").click();
  await expect(page.getByTestId("m4-pdpa-output")).toContainText("<THAI_ID_REDACTED>");
  await page.getByTestId("m4-crit-sheddable").click();
  await expect(page.getByTestId("m4-epp-winner")).toContainText("vllm-secondary-svc");
  await assertZeroOrphanedInputs();

  // M5: KEDA 3 replicas & INC-2026-1111
  await page.getByTestId("chapter-btn-m5").click();
  await expect(page.getByTestId("m5-keda-replicas")).toContainText("3 replicas");
  await assertZeroOrphanedInputs();

  // M6: SiamShield Perfect Storm & 5-DoD Auto-Fail
  await page.getByTestId("chapter-btn-m6").click();
  await page.getByTestId("m6-perfect-storm").click();
  await expect(page.getByTestId("m6-storm-telemetry")).toContainText("0 Leaks");
  await expect(page.getByTestId("m6-storm-telemetry")).toContainText("3 pods");
  await page.getByTestId("m6-tab-dod").click();
  await page.getByTestId("m6-af_pdpa").check();
  await expect(page.getByTestId("m6-dod-verdict")).toContainText("AUTO-FAIL");
  await assertZeroOrphanedInputs();

  // M7: Kueue Cohort, DRA v1 CEL, and Slurm Requeue
  await page.getByTestId("chapter-btn-m7").click();
  await expect(page.getByTestId("m7-summary-strip")).toContainText("100%");
  await page.getByTestId("m7-preset-preempt").click();
  await expect(page.getByTestId("m7-kueue-outcome")).toContainText("exit 143");
  await page.getByTestId("m7-tab-dra").click();
  await expect(page.getByTestId("m7-dra-results")).toContainText("NVIDIA L4");
  await page.getByTestId("m7-tab-slurm").click();
  await expect(page.getByTestId("m7-slurm-status")).toContainText("c[1-2]");
  await assertZeroOrphanedInputs();

  // Keyboard-accessible split separator
  const sep = page.locator('[role="separator"]');
  await sep.focus();
  const beforeRatio = Number(await sep.getAttribute("aria-valuenow"));
  await page.keyboard.press("ArrowRight");
  const afterRatio = Number(await sep.getAttribute("aria-valuenow"));
  expect(afterRatio).toBe(beforeRatio + 2);

  // Topology tab (M7 has 5 nodes) & Theme toggle & Persistence
  await page.getByTestId("stage-tab-topology").click();
  await expect(page.locator(".react-flow__node")).toHaveCount(5);

  const html = page.locator("html");
  await expect(html).toHaveClass(/dark/);
  await page.getByTestId("theme-toggle").click();
  await expect(html).not.toHaveClass(/dark/);

  await page.getByTestId("complete-m0").click();
  await page.reload();
  await expect(page.locator("header")).toContainText("1/8");

  expect(errors).toEqual([]);
});

test("mobile 390px layout has 0 horizontal overflow, closed drawer by default, and working tabs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  // Sidebar hidden on mobile load, full-width reader, 0 horizontal overflow
  await expect(page.locator("aside")).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);

  // Open drawer via toggle button & close via Escape
  await page.getByRole("button", { name: "Toggle chapter sidebar" }).click();
  await expect(page.locator("aside")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("aside")).toBeHidden();

  // Switch to Visualizer tab
  await page.getByRole("tab", { name: /Visualizer/i }).click();
  await expect(page.getByTestId("m0-ram-status")).toBeVisible();
});
