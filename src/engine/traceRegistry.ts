import { M0_SCENARIOS, buildM0TraceSession } from "./m0Trace";
import { M1_SCENARIOS, buildM1TraceSession } from "./m1Trace";
import { M2_SCENARIOS, buildM2TraceSession } from "./m2Trace";
import { M3_SCENARIOS, buildM3TraceSession } from "./m3Trace";
import { M4_SCENARIOS, buildM4TraceSession } from "./m4Trace";
import { M5_SCENARIOS, buildM5TraceSession } from "./m5Trace";
import { M6_SCENARIOS, buildM6TraceSession } from "./m6Trace";
import { M7_SCENARIOS, buildM7TraceSession } from "./m7Trace";
import type { SimulationSession, TraceSandboxConfig, TraceScenarioMeta } from "./traceSchema";

const TRACE_CHAPTERS = new Set(["m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7"]);

export function hasChapterTrace(chapterId: string): boolean {
  return TRACE_CHAPTERS.has(chapterId);
}

export function getChapterScenarios(chapterId: string): TraceScenarioMeta[] {
  switch (chapterId) {
    case "m0":
      return M0_SCENARIOS;
    case "m1":
      return M1_SCENARIOS;
    case "m2":
      return M2_SCENARIOS;
    case "m3":
      return M3_SCENARIOS;
    case "m4":
      return M4_SCENARIOS;
    case "m5":
      return M5_SCENARIOS;
    case "m6":
      return M6_SCENARIOS;
    case "m7":
      return M7_SCENARIOS;
    default:
      return [];
  }
}

export function buildChapterTraceSession(
  chapterId: string,
  scenarioId?: string,
  sandbox?: TraceSandboxConfig,
): SimulationSession | null {
  switch (chapterId) {
    case "m0":
      return buildM0TraceSession(scenarioId ?? M0_SCENARIOS[0].id, sandbox);
    case "m1":
      return buildM1TraceSession(scenarioId ?? M1_SCENARIOS[0].id, sandbox);
    case "m2":
      return buildM2TraceSession(scenarioId ?? M2_SCENARIOS[0].id, sandbox);
    case "m3":
      return buildM3TraceSession(scenarioId ?? M3_SCENARIOS[0].id, sandbox);
    case "m4":
      return buildM4TraceSession(scenarioId ?? M4_SCENARIOS[0].id);
    case "m5":
      return buildM5TraceSession(scenarioId ?? M5_SCENARIOS[0].id, sandbox);
    case "m6":
      return buildM6TraceSession(scenarioId ?? M6_SCENARIOS[0].id);
    case "m7":
      return buildM7TraceSession(scenarioId ?? M7_SCENARIOS[0].id);
    default:
      return null;
  }
}
