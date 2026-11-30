import { describe, expect, it } from "vitest";
import { INTERVIEW_CARDS } from "@/engine/m6Siamshield";
import { getChapterScenarios } from "@/engine/traceRegistry";
import { DEFAULT_BRIDGE_URL, normalizeBridgeUrl } from "./bridgeClient";
import { getSectionPresetSuggestion, getTraceScenarioForPreset } from "./sectionPresets";

describe("Phase 3 features (29 interview cards, section-preset sync, bridge client)", () => {
  it("provides all 29 canonical interview defense cards across M1-M6 with unique IDs", () => {
    expect(INTERVIEW_CARDS).toHaveLength(29);
    const ids = new Set(INTERVIEW_CARDS.map((c) => c.id));
    expect(ids.size).toBe(29);

    const counts: Record<string, number> = {};
    for (const c of INTERVIEW_CARDS) {
      counts[c.module] = (counts[c.module] ?? 0) + 1;
    }
    expect(counts).toEqual({ M1: 4, M2: 5, M3: 6, M4: 4, M5: 5, M6: 5 });
  });

  it("maps handbook section slugs to matching simulator presets and valid trace scenarios across M0-M6", () => {
    const cases: [string, string, string][] = [
      ["m0", "2-1-memory-budget-math-oom", "oom-trap"],
      ["m1", "bounded-queue-http-429", "bounded-429"],
      ["m2", "time-slicing-enforce-eager", "rtx4050"],
      ["m3", "pagedattention-apc", "config-c"],
      ["m4", "pdpa-guardrail-modulo-11", "pdpa-strict"],
      ["m5", "keda-dual-trigger", "keda-surge"],
      ["m6", "perfect-storm-isolation", "perfect-storm"],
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
