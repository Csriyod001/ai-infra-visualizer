import { expect, test } from "@playwright/test";

test("Packet Tracer Workbench: M4 scenarios, stepping, PDU diff, plane filters, and M6 KEDA 1->3 pod spawn", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/", { waitUntil: "networkidle" });

  // 1. M4 Topology Packet Tracer
  await page.getByTestId("chapter-btn-m4").click();
  await page.getByTestId("stage-tab-topology").click();
  await expect(page.getByTestId("trace-playback-bar")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".react-flow__node")).toHaveCount(5);

  // Switch to PDPA -> Redis Cache Hit and step forward
  await page.getByTestId("trace-scenario-select").selectOption("m4-pdpa-cache-hit");
  await expect(page.getByTestId("trace-narration")).toContainText("<THAI_ID_REDACTED>");
  await expect(page.getByTestId("pdu-diff-panel")).toContainText("<THAI_PHONE_REDACTED>");

  await page.getByTestId("trace-step-forward").click();
  await expect(page.getByTestId("trace-step-counter")).toContainText("Step 2/2");
  await expect(page.getByTestId("trace-narration")).toContainText("Cache Hit");
  await expect(page.getByTestId("pdu-diff-panel")).toContainText("gpuBypassed");

  // Step back returns to Step 1/2
  await page.getByTestId("trace-step-back").click();
  await expect(page.getByTestId("trace-step-counter")).toContainText("Step 1/2");

  // Switch to Zero-Trust NetworkPolicy DROP -> Step 2 spawns rogue-client (5 -> 6 nodes)
  await page.getByTestId("trace-scenario-select").selectOption("m4-zero-trust-drop");
  await expect(page.locator(".react-flow__node")).toHaveCount(5);
  await page.getByTestId("trace-step-forward").click();
  await expect(page.locator(".react-flow__node")).toHaveCount(6);
  await expect(page.getByTestId("trace-narration")).toContainText("NetworkPolicy DROP");
  await expect(page.getByTestId("trace-coderef")).toContainText("network-policies.yaml");

  // Plane filter toggle off/on for security
  await page.getByTestId("plane-filter-security").click();
  await expect(page.getByTestId("plane-filter-security")).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("plane-filter-security").click();
  await expect(page.getByTestId("plane-filter-security")).toHaveAttribute("aria-pressed", "true");

  // 2. M6 SiamShield Perfect Storm + KEDA 1->3 pod spawn
  await page.getByTestId("chapter-btn-m6").click();
  await expect(page.getByTestId("trace-scenario-select")).toHaveValue("m6-perfect-storm");
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await expect(page.getByTestId("pdu-diff-panel")).toContainText("<THAI_ID_REDACTED>");

  // Step to KEDA Scale-Out (Step 5/6)
  for (let i = 0; i < 4; i++) {
    await page.getByTestId("trace-step-forward").click();
  }
  await expect(page.getByTestId("trace-step-counter")).toContainText("Step 5/6");
  await expect(page.locator(".react-flow__node")).toHaveCount(6);
  await expect(page.getByTestId("pdu-diff-panel")).toContainText("pool-2");

  // Reset returns to Step 1/6 and 4 nodes
  await page.getByTestId("trace-reset").click();
  await expect(page.getByTestId("trace-step-counter")).toContainText("Step 1/6");
  await expect(page.locator(".react-flow__node")).toHaveCount(4);

  // Zero orphaned inputs
  const orphaned = await page.evaluate(() =>
    Array.from(document.querySelectorAll("input, select, textarea")).filter((i) => {
      const hasId = i.id && document.querySelector(`label[for="${i.id}"]`);
      const hasAria = i.getAttribute("aria-label") || i.getAttribute("aria-labelledby");
      return !hasId && !hasAria && !i.closest("label");
    }).length,
  );
  expect(orphaned).toBe(0);

  expect(errors).toEqual([]);
});

test("Packet Tracer Mobile 390px Dark & Light modes have 0 horizontal overflow", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#m6", { waitUntil: "networkidle" });

  await page.getByRole("tab", { name: /Visualizer/i }).click();
  await page.getByTestId("stage-tab-topology").click();
  await expect(page.getByTestId("trace-playback-bar")).toBeVisible({ timeout: 10_000 });

  const darkOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(darkOverflow).toBe(false);

  // Toggle Light Mode
  await page.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  const lightOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(lightOverflow).toBe(false);

  expect(errors).toEqual([]);
});

test("Packet Tracer Round 2: M0-M3 & M5 traces, Config Sandbox, SHA-256 Prefix Hash, KEDA 5->8 spawn, Node Drill-Down, and Section Play Trace", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/", { waitUntil: "networkidle" });

  // SPEC Guardrail #10 badge visible on stage header
  await expect(page.getByTestId("guardrail-10-badge")).toBeVisible();

  // M0 Topology: 4 nodes, switch to 16GB OOM Trap
  await page.getByTestId("stage-tab-topology").click();
  await expect(page.getByTestId("trace-playback-bar")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("spec-guardrail-10-banner")).toBeVisible();
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await page.getByTestId("trace-scenario-select").selectOption("m0-16gb-oom-trap");
  await page.getByTestId("trace-step-forward").click();
  await expect(page.getByTestId("pdu-diff-panel")).toContainText("25.2");

  // M1 Topology: 4 nodes + Sandbox Bounded switch
  await page.getByTestId("chapter-btn-m1").click();
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await page.getByTestId("sb-m1-bounded").click();
  await page.getByTestId("trace-step-forward").click();
  await expect(page.getByTestId("trace-narration")).toContainText("Zombie");
  await page.getByTestId("sandbox-reset").click();

  // M2 Topology: 4 nodes + PriorityClass spawn (4 -> 6)
  await page.getByTestId("chapter-btn-m2").click();
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await page.getByTestId("trace-scenario-select").selectOption("m2-priority-preemption");
  await page.getByTestId("trace-step-forward").click();
  await expect(page.locator(".react-flow__node")).toHaveCount(6);

  // M3 Topology: Chained SHA-256 Prefix Hash Visualizer (Timestamp ON -> 0%, OFF -> 100%)
  await page.getByTestId("chapter-btn-m3").click();
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await expect(page.getByTestId("m3-prefix-hash-visualizer")).toBeVisible();
  await expect(page.getByTestId("m3-hash-hit-rate")).toContainText("0%");
  await page.getByTestId("sb-m3-ts").click();
  await expect(page.getByTestId("m3-hash-hit-rate")).toContainText("100%");

  // M5 Topology: INC-2026-1111 Step 0 = 5 nodes -> Step 4 (index 3) spawns vllm-primary-2/3 + PVC = 8 nodes -> Reset = 5
  await page.getByTestId("chapter-btn-m5").click();
  await expect(page.locator(".react-flow__node")).toHaveCount(5);
  for (let i = 0; i < 3; i++) {
    await page.getByTestId("trace-step-forward").click();
  }
  await expect(page.locator(".react-flow__node")).toHaveCount(8);
  await expect(page.getByTestId("pdu-diff-panel")).toContainText("vllm-primary-2");
  await expect(page.getByTestId("pdu-diff-panel")).toContainText("hf-model-cache-pvc");

  // Node Drill-Down timeline: click node & jump to Step 1
  await expect(page.getByTestId("node-drilldown-timeline")).toBeVisible();
  await page.getByTestId("drilldown-step-0").click();
  await expect(page.getByTestId("trace-step-counter")).toContainText("Step 1/6");
  await expect(page.locator(".react-flow__node")).toHaveCount(5);

  // Section Preset "Play Trace" jumps to Topology and loads scenario
  await page.getByTestId("stage-tab-simulator").click();
  await page.getByTestId("toc-item").filter({ hasText: /DCGM|SM_ACTIVE|Prefill/i }).first().click();
  const playTraceBtn = page.getByTestId("play-section-trace");
  if ((await playTraceBtn.count()) > 0) {
    await playTraceBtn.click();
    await expect(page.getByTestId("trace-playback-bar")).toBeVisible();
  }

  expect(errors).toEqual([]);
});
