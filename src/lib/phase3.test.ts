import { describe, expect, it } from "vitest";
import { INTERVIEW_CARDS } from "@/engine/m6Siamshield";
import { DEFAULT_BRIDGE_URL, normalizeBridgeUrl } from "./bridgeClient";
import { getSectionPresetSuggestion } from "./sectionPresets";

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

  it("maps handbook section slugs to matching simulator presets across M0-M6", () => {
    expect(getSectionPresetSuggestion("m0", "2-1-memory-budget-math-oom")?.presetId).toBe("oom-trap");
    expect(getSectionPresetSuggestion("m1", "bounded-queue-http-429")?.presetId).toBe("bounded-429");
    expect(getSectionPresetSuggestion("m2", "time-slicing-enforce-eager")?.presetId).toBe("rtx4050");
    expect(getSectionPresetSuggestion("m3", "pagedattention-apc")?.presetId).toBe("config-c");
    expect(getSectionPresetSuggestion("m4", "pdpa-guardrail-modulo-11")?.presetId).toBe("pdpa-strict");
    expect(getSectionPresetSuggestion("m5", "keda-dual-trigger")?.presetId).toBe("keda-surge");
    expect(getSectionPresetSuggestion("m6", "perfect-storm-isolation")?.presetId).toBe("perfect-storm");
    expect(getSectionPresetSuggestion("m0", null)).toBeNull();
  });

  it("normalizes bridge URLs cleanly", () => {
    expect(normalizeBridgeUrl("http://127.0.0.1:8787///")).toBe(DEFAULT_BRIDGE_URL);
    expect(normalizeBridgeUrl("   ")).toBe(DEFAULT_BRIDGE_URL);
  });
});
