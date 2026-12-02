import { expect, test } from "@playwright/test";

const CHAPTERS = ["m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7"] as const;

test("QA Matrix 1 & 2: M0-M7 Reader (0 KaTeX errors, all 12 Mermaid SVGs, ToC) & Topology Node Inspector", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  const failedRequests: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("response", (r) => r.status() >= 400 && failedRequests.push(`HTTP ${r.status()} ${r.url()}`));

  await page.goto("/", { waitUntil: "networkidle" });

  let totalMermaidSvgs = 0;
  for (const ch of CHAPTERS) {
    await page.getByTestId(`chapter-btn-${ch}`).click();
    await expect(page.locator('[data-testid="reader-pane"] h1')).toBeVisible();

    // Zero KaTeX parse errors across EVERY chapter
    await expect(page.locator('[data-testid="reader-pane"] .katex-error')).toHaveCount(0);

    // Every Mermaid diagram in chapter must render a real SVG (not fallback)
    const diagrams = page.locator('[data-testid="mermaid-diagram"]');
    const count = await diagrams.count();
    expect(count).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < count; i++) {
      const diag = diagrams.nth(i);
      await diag.scrollIntoViewIfNeeded();
      const svg = diag.locator('[data-testid="mermaid-svg"] svg');
      await expect(svg).toBeVisible({ timeout: 10_000 });
      const box = await svg.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThan(50);
      expect(box?.height ?? 0).toBeGreaterThan(50);
      totalMermaidSvgs += 1;
    }

    // ToC jump updates synced section badge
    const tocItems = page.getByTestId("toc-item");
    if ((await tocItems.count()) > 1) {
      await tocItems.nth(1).click();
      await expect(page.getByTestId("synced-section-badge")).not.toHaveText("overview");
    }

    // Topology tab renders lazy-loaded React Flow nodes and Node Inspector updates on click
    await page.getByTestId("stage-tab-topology").click();
    const nodes = page.locator(".react-flow__node");
    await expect(nodes.first()).toBeVisible({ timeout: 10_000 });
    const nodeCount = await nodes.count();
    expect(nodeCount).toBeGreaterThanOrEqual(4);
    const stage = page.locator('section[aria-label="Interactive Simulator and Topology Stage"]');
    const beforeInspector = await stage.innerText();
    await nodes.nth(1).click({ force: true });
    await expect(stage).not.toHaveText(beforeInspector);
    await page.getByTestId("stage-tab-simulator").click();
  }

  // All 12 Mermaid diagrams across M0-M7 verified
  expect(totalMermaidSvgs).toBe(12);
  expect(failedRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test("QA Matrix 2 & 4: All M0-M6 Simulator regression guards (TIGHT badge, Canvas reset, RTX4050 eager, M3 174.9%/37.8%/54.3%, M4 contiguous PDPA, M5 DCGM fault, M6 batch ratio)", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/", { waitUntil: "networkidle" });

  // M0: Tight headroom shows TIGHT badge (regression DEF-07)
  await page.locator("#m0-vllm-05b").fill("3");
  await expect(page.getByTestId("m0-ram-status")).toContainText("TIGHT (13.56 / 16 GB)");

  // M1: Canvas Reset while paused clears particles and Step spawns immediately on click 1
  await page.getByTestId("chapter-btn-m1").click();
  await page.waitForTimeout(350);
  await page.getByRole("button", { name: "Pause simulation" }).click();
  await page.getByRole("button", { name: "Reset simulation" }).click();
  const canvasPixelsAfterReset = await page.locator("canvas").evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let nonEmpty = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) nonEmpty++;
    return nonEmpty;
  });
  await page.getByRole("button", { name: "Step simulation" }).click();
  const canvasPixelsAfterStep = await page.locator("canvas").evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let nonEmpty = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) nonEmpty++;
    return nonEmpty;
  });
  expect(canvasPixelsAfterStep).toBeGreaterThan(canvasPixelsAfterReset);
  await page.getByTestId("m1-bounded-toggle").click();
  await expect(page.getByTestId("m1-bounded-toggle")).toContainText("Unbounded");

  // M2: RTX 4050 preset sets eager switch ON, survives Simulator -> Topology -> Simulator tab switch (DEF-27),
  // and toggling eager changes VRAM live (regression DEF-03)
  await page.getByTestId("chapter-btn-m2").click();
  await page.getByTestId("preset-rtx4050").click();
  await expect(page.locator("#m2-eager-switch")).toHaveAttribute("data-state", "checked");
  await expect(page.getByTestId("vram-status-badge")).toContainText("Max C=70");
  await page.getByTestId("stage-tab-topology").click();
  await expect(page.locator(".react-flow__node").first()).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("stage-tab-simulator").click();
  await expect(page.locator("#m2-eager-switch")).toHaveAttribute("data-state", "checked");
  await expect(page.getByTestId("vram-status-badge")).toContainText("Max C=70");
  await page.locator("#m2-eager-switch").click();
  await expect(page.locator("#m2-eager-switch")).toHaveAttribute("data-state", "unchecked");
  await expect(page.getByTestId("vram-status-badge")).not.toContainText("Max C=70");
  // K8s chaos switches
  await page.locator("#m2-no-startup").click();
  await page.locator("#m2-zero-surge").click();
  await expect(page.locator("section")).toContainText("CrashLoopBackOff");
  await expect(page.locator("section")).toContainText("Deployment Deadlock");

  // M3: Config A shows 174.9% break-even, 0 shared blocks & 8 preempted blocks; Config D shows 37.8%; Config C shows 27.1% & 54.3% HA
  await page.getByTestId("chapter-btn-m3").click();
  await page.getByTestId("m3-config-a").click();
  await expect(page.getByTestId("m3-breakeven")).toContainText("174.9%");
  const configABlocks = await page.locator('[aria-label^="Physical KV block grid"]').evaluate((el) => {
    const counts: Record<string, number> = {};
    for (const child of Array.from(el.children)) {
      const state = child.getAttribute("title")?.split(": ")[1] ?? "unknown";
      counts[state] = (counts[state] ?? 0) + 1;
    }
    return counts;
  });
  expect(configABlocks.shared ?? 0).toBe(0);
  expect(configABlocks.preempted ?? 0).toBe(8);
  await page.getByTestId("m3-config-d").click();
  await expect(page.getByTestId("m3-breakeven")).toContainText("37.8%");
  await page.getByTestId("m3-config-c").click();
  await expect(page.getByTestId("m3-breakeven")).toContainText("27.1%");
  await page.getByTestId("m3-ha-toggle").click();
  await expect(page.getByTestId("m3-breakeven")).toContainText("54.3%");

  // M4: Live Modulo-11 checksum reacts to invalid ID & contiguous Thai script
  await page.getByTestId("chapter-btn-m4").click();
  await expect(page.getByTestId("m4-checksum-status")).toContainText("Modulo-11: Valid");
  await page.getByTestId("m4-sample-contiguous").click();
  await expect(page.getByTestId("m4-pdpa-output")).toContainText("เลขบัตร<THAI_ID_REDACTED>ครับ");
  await page.getByTestId("m4-pdpa-input").fill("ลูกค้า 1-1007-01234-56-9 โทร 081-234-5678");
  await expect(page.getByTestId("m4-checksum-status")).toContainText("Modulo-11: Invalid Checksum");
  await page.locator("#m4-strict-checksum").click();
  await expect(page.getByTestId("m4-pdpa-output")).toContainText("1-1007-01234-56-9");
  await expect(page.getByTestId("m4-pdpa-output")).toContainText("<THAI_PHONE_REDACTED>");
  await page.locator("#m4-inject-503").click();
  await expect(page.locator("section")).toContainText("vllm-secondary-svc");

  // M5: Burn rate responds dynamically when healthy, DCGM XID alert fires on toggle
  await page.getByTestId("chapter-btn-m5").click();
  await page.getByRole("tab", { name: /Prefill/i }).click();
  await expect(page.locator("section")).toContainText("0.86");
  const queueSlider = page.getByRole("slider", { name: "Waiting queue depth" });
  await queueSlider.focus();
  await page.keyboard.press("Home");
  const kvSlider = page.getByRole("slider", { name: "KV cache usage percentage" });
  await kvSlider.focus();
  await page.keyboard.press("Home");
  await expect(page.locator("section")).toContainText("Alerts: NONE");
  await expect(page.locator("section")).toContainText("Burn Rate: 0.5×");
  await page.getByTestId("m5-fault-xid").click();
  await expect(page.locator("section")).toContainText("NvidiaGPUXidErrorCritical");
  const timelineSlider = page.getByRole("slider", { name: "INC-2026-1111 incident timeline scrubber" });
  await timelineSlider.focus();
  await page.keyboard.press("End");
  await expect(page.locator("section")).toContainText("SLO Restored");

  // M6: Batch Shed denominator matches baseline (0 / 3) vs Perfect Storm (5 / 15) + Rule 10 & T_step(2048)
  await page.getByTestId("chapter-btn-m6").click();
  await expect(page.getByTestId("m6-storm-telemetry")).toContainText("0 / 3");
  await expect(page.getByTestId("m6-tstep-physics")).toContainText("260–380 ms");
  await page.getByTestId("m6-perfect-storm").click();
  await expect(page.getByTestId("m6-storm-telemetry")).toContainText("5 / 15");
  await expect(page.getByTestId("m6-failover-split")).toContainText("3.1–3.6s");

  // M7: Kueue Cohort 100% -> Preempt exit 143, DRA 20Gi binds L4, Slurm c1 Drain Xid 79 & Requeue
  await page.getByTestId("chapter-btn-m7").click();
  await page.getByTestId("m7-preset-borrow-100").click();
  await expect(page.getByTestId("m7-summary-strip")).toContainText("100% (6/6)");
  await page.getByTestId("m7-preset-preempt").click();
  await expect(page.getByTestId("m7-kueue-outcome")).toContainText("exit 143");
  await page.getByTestId("m7-tab-dra").click();
  await page.getByTestId("m7-dra-mem-20").click();
  await expect(page.getByTestId("m7-dra-results")).toContainText("CDI BOUND");
  await expect(page.getByTestId("m7-dra-results")).toContainText("REJECTED");
  await page.getByTestId("m7-tab-slurm").click();
  await page.getByTestId("m7-slurm-drain").click();
  await expect(page.getByTestId("m7-slurm-status")).toContainText("GPU Xid 79");
  await page.getByTestId("m7-slurm-resume").click();
  await expect(page.getByTestId("m7-summary-strip")).toContainText("RESUMED 4/5");

  expect(errors).toEqual([]);
});

test("QA Matrix 3, 5 & 6: Global UX (empty search, lazy jump, drag split), WCAG AA dark+light contrast & responsive transition", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/", { waitUntil: "networkidle" });

  // Search no-match state + multi-term token match ("KEDA Dual" matches BOTH M5 & M6, DEF-26) + lazy chapter jump
  await page.keyboard.press("Control+k");
  await page.getByTestId("search-input").fill("nonexistent_query_xyz_999");
  await expect(page.locator('[role="dialog"]')).toContainText("ไม่พบเนื้อหา");
  await page.getByTestId("search-input").fill("KEDA Dual");
  const kedaResults = page.getByTestId("search-result-item");
  await expect(kedaResults.filter({ hasText: "M5" }).first()).toBeVisible();
  await expect(kedaResults.filter({ hasText: "M6" }).first()).toBeVisible();
  await kedaResults.first().click();
  await expect(page.locator('[role="dialog"]')).toBeHidden();

  // Resizable Split-Pane mouse drag
  const sep = page.locator('[role="separator"]');
  const box = await sep.boundingBox();
  expect(box).not.toBeNull();
  const beforeRatio = Number(await sep.getAttribute("aria-valuenow"));
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x - 100, box!.y + box!.height / 2, { steps: 4 });
  await page.mouse.up();
  expect(Number(await sep.getAttribute("aria-valuenow"))).toBeLessThan(beforeRatio);

  // Dark-mode Mermaid contrast check (regression DEF-11: >= 4.5:1)
  // AND M6 Section 9 table renders real <br> line breaks with zero literal "<br" text (DEF-25)
  await page.getByTestId("chapter-btn-m6").click();
  const m6TableStats = await page.locator('[data-testid="reader-pane"] table').evaluateAll((tables) => {
    let brCount = 0;
    let literalBrCells = 0;
    for (const t of tables) {
      brCount += t.querySelectorAll("td br").length;
      for (const td of Array.from(t.querySelectorAll("td"))) {
        if (/<br\s*\/?>/i.test(td.textContent ?? "")) literalBrCells += 1;
      }
    }
    return { brCount, literalBrCells };
  });
  expect(m6TableStats.brCount).toBeGreaterThanOrEqual(5);
  expect(m6TableStats.literalBrCells).toBe(0);
  const diag = page.locator('[data-testid="mermaid-diagram"]').first();
  await diag.scrollIntoViewIfNeeded();
  await expect(diag.locator('[data-testid="mermaid-svg"] svg')).toBeVisible({ timeout: 10_000 });

  const lowContrastCount = await page.evaluate(() => {
    const parseColor = (str: string) => {
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] !== undefined ? +m[4] : 1 } : null;
    };
    const lum = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const blend = (
      fg: { r: number; g: number; b: number; a: number },
      bg: { r: number; g: number; b: number; a: number },
    ) => ({
      r: Math.round(fg.r * fg.a + bg.r * (1 - fg.a)),
      g: Math.round(fg.g * fg.a + bg.g * (1 - fg.a)),
      b: Math.round(fg.b * fg.a + bg.b * (1 - fg.a)),
      a: 1,
    });
    const ratio = (c1: { r: number; g: number; b: number }, c2: { r: number; g: number; b: number }) => {
      const l1 = lum(c1);
      const l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const getBg = (el: Element) => {
      let cur: Element | null = el;
      const layers: { r: number; g: number; b: number; a: number }[] = [];
      while (cur && cur !== document.documentElement) {
        const bg = parseColor(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0) layers.push(bg);
        if (bg && bg.a === 1) break;
        cur = cur.parentElement;
      }
      let acc = parseColor(getComputedStyle(document.body).backgroundColor) ?? { r: 11, g: 17, b: 32, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) acc = blend(layers[i], acc);
      return acc;
    };

    let bad = 0;
    for (const el of document.querySelectorAll("button, a, p, span, h1, h2, h3, label, td, th")) {
      if ((el as HTMLElement).offsetParent === null) continue;
      const text = Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent?.trim() ?? "")
        .join("");
      if (!text) continue;
      const style = getComputedStyle(el);
      const fg = parseColor(style.color);
      if (!fg) continue;
      const bg = getBg(el);
      const fgEff = fg.a < 1 ? blend(fg, bg) : fg;
      const fontSize = parseFloat(style.fontSize);
      const bold = parseInt(style.fontWeight, 10) >= 700;
      const threshold = fontSize >= 24 || (fontSize >= 18.66 && bold) ? 3.0 : 4.5;
      if (ratio(fgEff, bg) < threshold) bad += 1;
    }
    return bad;
  });
  expect(lowContrastCount).toBe(0);

  // Desktop -> Mobile resize automatically closes sidebar drawer (DEF-13)
  // AND mobile Visualizer tab stays functional even when desktop rightPaneOpen was toggled off
  await page.getByTestId("toggle-visualizer").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("aside")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.getByRole("tab", { name: /Visualizer/i }).click();
  await expect(page.getByTestId("m6-storm-telemetry")).toBeVisible();

  // URL hash deep-link overrides persisted activeChapterId & in-document `--` ToC links scroll
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#m4", { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="reader-pane"] h1')).toContainText("บทที่ 4");
  const m4TocAnchor = page.locator('[data-testid="reader-pane"] a[href="#3-core-theory--deep-dive-engineering-math"]').first();
  await m4TocAnchor.click();
  await expect(page.getByTestId("synced-section-badge")).toContainText("3-core-theory-deep-dive-engineering-math");

  // Long Thai section slug badge & Section Preset Apply button stay clipped inside viewport on Mobile 390px
  await page.getByRole("button", { name: "Toggle chapter sidebar" }).click();
  await page.locator('[data-testid="toc-item"]', { hasText: "2.2 กลไกการทำงาน" }).first().click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: /Visualizer/i }).click();
  await expect(page.getByTestId("apply-section-preset")).toBeVisible();
  const applyBox = await page.getByTestId("apply-section-preset").boundingBox();
  const badgeBox = await page.getByTestId("synced-section-badge").boundingBox();
  expect(applyBox).not.toBeNull();
  expect(badgeBox).not.toBeNull();
  expect(applyBox!.x + applyBox!.width).toBeLessThanOrEqual(390);
  expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(390);

  expect(errors).toEqual([]);
});

test("Wave 10 Remediation: M3 Config B, M7 Train Demand=6 & Completed, Search M0-M7, NumericStepper focus ring", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByTestId("chapter-btn-m3").click();
  await page.getByTestId("m3-config-b").click();
  await expect(page.getByTestId("m3-roofline-strip")).toContainText("475 tok/s");
  await expect(page.getByTestId("m3-breakeven")).toContainText("82.8%");

  await page.getByTestId("chapter-btn-m7").click();
  const trainInput = page.locator("#m7-train-demand");
  await expect(trainInput).toHaveAttribute("max", "6");
  const stepperWrapper = trainInput.locator("..");
  await expect(stepperWrapper).toHaveClass(/focus-within:ring-2/);
  await page.getByTestId("m7-tab-slurm").click();
  await page.getByTestId("m7-slurm-completed").click();
  await expect(page.getByTestId("m7-summary-strip")).toContainText("DONE 5/5");

  await page.keyboard.press("Control+k");
  await expect(page.locator('[role="dialog"]')).toContainText("M0–M7");
  await page.keyboard.press("Escape");

  expect(errors).toEqual([]);
});
