import { describe, expect, it } from "vitest";
import { INTERVIEW_CARDS } from "@/engine/m6Siamshield";
import { getChapterScenarios } from "@/engine/traceRegistry";
import { DEFAULT_BRIDGE_URL, normalizeBridgeUrl } from "./bridgeClient";
import { getSectionPresetSuggestion, getTraceScenarioForPreset } from "./sectionPresets";

describe("Phase 3 features (34 interview cards, section-preset sync, bridge client)", () => {
  it("provides all 34 canonical interview defense cards across M1-M7 with unique IDs", () => {
    expect(INTERVIEW_CARDS).toHaveLength(34);
    const ids = new Set(INTERVIEW_CARDS.map((c) => c.id));
    expect(ids.size).toBe(34);

    const counts: Record<string, number> = {};
    for (const c of INTERVIEW_CARDS) {
      counts[c.module] = (counts[c.module] ?? 0) + 1;
    }
    expect(counts).toEqual({ M1: 4, M2: 5, M3: 6, M4: 4, M5: 5, M6: 5, M7: 5 });

    expect(INTERVIEW_CARDS.find((c) => c.id === "m2-q2")?.a).toContain("403 FLOPs/Byte");
    expect(INTERVIEW_CARDS.find((c) => c.id === "m2-q3")?.a).toContain("CUDA MPS");
    expect(INTERVIEW_CARDS.find((c) => c.id === "m3-q6")?.a).toContain("1.75 GiB");
    expect(INTERVIEW_CARDS.find((c) => c.id === "m3-q6")?.a).toContain("35–38 ms");
  });

  it("maps handbook section slugs to matching simulator presets and valid trace scenarios across M0-M7", () => {
    const cases: [string, string, string][] = [
      ["m0", "2-1-memory-budget-math-oom", "oom-trap"],
      ["m1", "bounded-queue-http-429", "bounded-429"],
      ["m2", "time-slicing-enforce-eager", "rtx4050"],
      ["m3", "pagedattention-apc", "config-c"],
      ["m4", "pdpa-guardrail-modulo-11", "pdpa-strict"],
      ["m5", "keda-dual-trigger", "keda-surge"],
      ["m6", "perfect-storm-isolation", "perfect-storm"],
      ["m7", "3-2-cohort-borrowing-preemption", "kueue-preempt"],
      ["m7", "dra-cel-selector", "dra-cel"],
      ["m7", "slurm-drain-xid79", "slurm-requeue"],
    ];
    for (const [ch, slug, expectedPreset] of cases) {
      const suggestion = getSectionPresetSuggestion(ch, slug);
      expect(suggestion?.presetId).toBe(expectedPreset);
      const scenarioIds = getChapterScenarios(ch).map((s) => s.id);
      expect(scenarioIds).toContain(suggestion?.traceScenarioId);
      expect(getTraceScenarioForPreset(ch, expectedPreset)).toBe(suggestion?.traceScenarioId);
    }
    expect(getSectionPresetSuggestion("m0", null)).toBeNull();
  });

  it("normalizes bridge URLs cleanly", () => {
    expect(normalizeBridgeUrl("http://127.0.0.1:8787///")).toBe(DEFAULT_BRIDGE_URL);
    expect(normalizeBridgeUrl("   ")).toBe(DEFAULT_BRIDGE_URL);
  });
});
