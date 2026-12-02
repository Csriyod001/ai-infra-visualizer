import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("phase 3 standalone mode: 34 interview cards, mastered persistence, and offline bridge modal with 0 console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/");
  await page.getByTestId("chapter-btn-m6").click();
  await page.getByTestId("m6-tab-cards").click();

  // Verify 34 Interview Defense Cards & module filtering (including M7)
  await expect(page.getByTestId("m6-cards-header")).toContainText("1/34");
  await expect(page.getByTestId("m6-mastered-count")).toContainText("0/34 Mastered");

  await page.getByTestId("m6-filter-m7").click();
  await expect(page.getByTestId("m6-cards-header")).toContainText("M7 · 1/5");

  await page.getByTestId("m6-filter-m3").click();
  await expect(page.getByTestId("m6-cards-header")).toContainText("M3 · 1/6");

  await page.getByTestId("m6-toggle-mastered").click();
  await expect(page.getByTestId("m6-mastered-count")).toContainText("1/34 Mastered");

  // Reload & verify mastered card persisted
  await page.reload();
  await page.getByTestId("m6-tab-cards").click();
  await expect(page.getByTestId("m6-mastered-count")).toContainText("1/34 Mastered");

  // Open Live Bridge Modal in standalone mode -> 0 console errors
  await page.getByTestId("bridge-trigger").click();
  await expect(page.getByTestId("bridge-status-badge")).toContainText("Standalone Mode");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("bridge-status-badge")).toBeHidden();

  // Verify Workbench Mode Switcher & Code X-Ray offline notice produce 0 console errors
  await page.getByTestId("stage-tab-topology").click();
  await expect(page.getByTestId("workbench-mode-offline")).toBeVisible();
  await expect(page.getByTestId("workbench-mode-python-bridge")).toBeVisible();
  await expect(page.getByTestId("workbench-mode-live-tap")).toBeVisible();
  await page.getByTestId("inspector-tab-xray").click();
  await expect(page.getByTestId("code-xray-offline-notice")).toBeVisible();

  expect(errors).toEqual([]);
});

test.describe("phase 3 live FastAPI bridge integration", () => {
  let bridgeProc: ChildProcess | null = null;

  test.beforeAll(async () => {
    const bridgeDir = path.resolve(process.cwd(), "bridge");
    const venvUvicorn = path.join(bridgeDir, ".venv/bin/uvicorn");
    bridgeProc = spawn(
      venvUvicorn,
      ["app:app", "--host", "127.0.0.1", "--port", "8787"],
      { cwd: bridgeDir, stdio: "ignore" },
    );

    // Wait for FastAPI bridge health endpoint
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch("http://127.0.0.1:8787/api/health");
        if (res.ok) return;
      } catch {
        // wait
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error("Timed out waiting for FastAPI bridge on 127.0.0.1:8787");
  });

  test.afterAll(async () => {
    if (bridgeProc && !bridgeProc.killed) {
      bridgeProc.kill("SIGTERM");
    }
  });

  test("connects to live FastAPI bridge, runs SiamShield Python lab, and verifies Python VRAM parity", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));

    await page.goto("/");
    await page.getByTestId("bridge-trigger").click();
    await page.getByTestId("bridge-connect-btn").click();
    await expect(page.getByTestId("bridge-status-badge")).toContainText("Bridge Live");

    // Run real Python m6-capstone lab and M7 verify_m7.sh static verification
    await page.getByRole("tab", { name: "Python Labs" }).click();
    await page.getByTestId("bridge-run-m6-capstone").click();
    await expect(page.getByTestId("bridge-lab-output")).toContainText("Exit 0", { timeout: 15_000 });
    await expect(page.getByTestId("bridge-lab-output")).toContainText("SiamShield");

    await page.getByTestId("bridge-run-m7-verify").click();
    await expect(page.getByTestId("bridge-lab-output")).toContainText("Exit 0", { timeout: 15_000 });
    await expect(page.getByTestId("bridge-lab-output")).toContainText("ALL MILESTONE 7 CHECKS PASSED");

    // Run real Python vs TS VRAM parity
    await page.getByRole("tab", { name: "VRAM Parity" }).click();
    await page.getByTestId("bridge-run-parity").click();
    await expect(page.getByTestId("bridge-parity-result")).toContainText("EXACT MATCH (0.00 GiB diff");

    // Close and re-open Bridge modal -> labs re-hydrate automatically instead of rendering blank
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("bridge-status-badge")).toBeHidden();
    await page.getByTestId("bridge-trigger").click();
    await expect(page.getByTestId("bridge-status-badge")).toContainText("Bridge Live");
    await page.getByRole("tab", { name: "Python Labs" }).click();
    await expect(page.getByTestId("bridge-run-m6-capstone")).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press("Escape");

    // Switch to M4 -> Run Python Lab (Bridge) -> verify real Python trace & Code X-Ray
    await page.getByTestId("chapter-btn-m4").click();
    await page.getByTestId("workbench-mode-python-bridge").click();
    await expect(page.getByTestId("python-bridge-status-badge")).toContainText("Python Lab Live", {
      timeout: 10_000,
    });
    await expect(page.getByTestId("trace-narration")).toContainText("PDPA");
    await expect(page.getByTestId("guardrail-10-badge")).toBeVisible();

    // Open Code X-Ray tab and verify real handbook Python file is highlighted
    await page.getByTestId("inspector-tab-xray").click();
    await expect(page.getByTestId("code-xray-viewer")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("code-xray-viewer")).toContainText("PDPAPIIMasker");

    // Switch to Live Cluster Tap -> send probe -> switch back to Inspector tab -> verify live trace session
    await page.getByTestId("workbench-mode-live-tap").click();
    await expect(page.getByTestId("live-tap-bar")).toBeVisible();
    await page.getByTestId("live-tap-probe-btn").click();
    await page.getByTestId("inspector-tab-details").click();
    await expect(page.getByTestId("trace-narration")).toContainText("8000", { timeout: 10_000 });

    expect(errors).toEqual([]);
  });
});
