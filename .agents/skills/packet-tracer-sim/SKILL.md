---
name: packet-tracer-sim
description: >-
  Use whenever adding or updating a Packet Tracer Workbench scenario, TraceEvent sequence,
  non-invasive Python lab tracer in bridge/tracers/, Code X-Ray codeRef, or Live Cluster Tap
  flow for modules M0–M7.
---

# Packet Tracer Workbench & Bridge Tracer Skill

## 1. `TraceEvent` & `SimulationSession` Schema Contract (`src/engine/traceSchema.ts`)

Both Offline TypeScript traces (`src/engine/m0Trace.ts`–`m7Trace.ts`) and FastAPI Bridge traces (`bridge/tracers/*.py`, `/api/live/probe-request`) MUST emit identical camelCase JSON matching `SimulationSession`:

```ts
interface SimulationSession {
  sessionId: string;
  chapterId: "m0" | "m1" | "m2" | "m3" | "m4" | "m5" | "m6" | "m7";
  scenarioId: string;
  scenarioTitle: string;
  scenarioSubtitle: string;
  modeNote?: string;              // MUST state SPEC Guardrail #10
  prefixHashChain?: PrefixHashBlock[];
  events: TraceEvent[];
}

interface TraceEvent {
  step: number;                   // 0-based sequential index
  tMs: number;                    // cumulative timestamp (ms)
  plane: "data" | "control" | "security" | "telemetry";
  packetId: string;               // unique per hop
  label: string;                  // concise edge pill label
  fromNode: string;               // MUST match MODULE_TOPOLOGIES[chapterId] or spawned node id
  toNode: string;
  status: "ok" | "cached" | "shed_429" | "dropped" | "failover" | "error" | "scaling";
  pdu?: {
    protocol?: string;
    before: Record<string, unknown> | string;
    after: Record<string, unknown> | string;
    changedKeys?: string[];
  };
  graphPatch?: {
    nodeMetrics?: Record<string, NodeMetricsPatch>;
    spawnNodes?: SpawnNodeSpec[];
    removeNodeIds?: string[];
    spawnEdges?: SpawnEdgeSpec[];
    removeEdgeIds?: string[];
  };
  codeRef?: {
    file: string;                 // e.g. "../handbook/labs/m4-gateway/mock_vllm_server/app.py"
    symbol?: string;              // e.g. "chat_completions"
    lineHint?: string;            // e.g. "L370-L436"
  };
  narrationTh: string;            // Thai technical explanation of what happened at this hop
}
```

- **Deterministic Folding**: `materializeGraphStateAtStep(baseNodes, baseEdges, events, stepIndex)` folds `events[0..stepIndex]` from scratch on every seek/step/reset. Never rely on imperative side effects across steps.

---

## 2. Packet Status & Plane Color Rules

All colors MUST use OKLCH CSS variables from `src/index.css` (zero hardcoded hex in `.tsx`, always paired with explicit `shortLabel` text per `DESIGN.md`):

| `PacketStatus` | CSS Token | Edge `shortLabel` | Semantic Meaning |
|---|---|---|---|
| `ok` | `--tone-emerald` | `OK` | Healthy request / probe 200 / SLO met |
| `cached` | `--tone-cyan` | `CACHE HIT` | Redis exact cache hit or APC prefix block hit |
| `scaling` | `--tone-cyan` | `SCALE` | KEDA replica scale-out / dynamic pod spawn |
| `shed_429` | `--tone-amber` | `429 SHED` | Bounded semaphore, RPM quota, or EPP KV > 85% shed |
| `failover` | `--tone-amber` | `FAILOVER` | Automated primary -> secondary fallback |
| `dropped` | `--tone-rose` | `DROP` | NetworkPolicy / Zero-Trust drop |
| `error` | `--tone-rose` | `ERR 503` | OOM, `/readyz` 503, Chaos 503, or unreachable port |

Plane badges (`TraceInspectorDock.tsx`): `data` (`cyan`), `control` (`amber`), `security` (`emerald`), `telemetry` (`neutral`).

---

## 3. Non-Invasive Python Tracer Guide (`bridge/tracers/`)

1. **Read-Only SSOT**: All tracer code lives strictly in `visualizer/bridge/tracers/`. **NEVER** modify `/home/non/labs/ai-infra/handbook/`.
2. **Dynamic Import**: Use `load_handbook_module(mod_name, rel_path, extra_sys_paths)` from `bridge/tracers/__init__.py` (`importlib.util.spec_from_file_location`). Pass `extra_sys_paths` when a lab imports sibling modules (e.g., `labs/m4-gateway` or `labs/m5-observability-sre/chaos`).
3. **Per-Request Isolation**: Instantiate fresh `ServiceConfig`, `BoundedInferenceEngine`, `MockVLLMServer`, `EndpointPickerScorer`, and `GatewayResilienceRouter` instances inside each trace call—never share mutable global state across requests.
4. **Async & Temp FS**: Inside FastAPI async tracers, always `await` async methods directly (never call `asyncio.run()`). Use `tempfile.TemporaryDirectory()` for writable `HF_HOME` checks.
5. **Topology Alignment**: Every `fromNode` / `toNode` / `graphPatch.nodeMetrics` key MUST match `MODULE_TOPOLOGIES[chapterId]` in `src/components/visualizer/moduleTopologies.ts` (or a `spawnNodes` ID created in an earlier/current step).
6. **Code X-Ray Accuracy**: Set `codeRef.file` relative to `visualizer/` (`"../handbook/..."`) plus `symbol` and `lineHint` (`"L130-L186"`) so `GET /api/handbook/file` highlights the exact lines.
7. **Security Guards (`bridge/app.py`)**:
   - `GET /api/handbook/file` MUST go through `resolve_handbook_file()` (blocks `..`, `\`, leading `/`, `\x00`, symlink escapes outside `HANDBOOK_DIR`, and files > 256 KB).
   - `POST /api/live/probe-request` MUST validate both `target_url` and `metrics_url` through `validate_local_metrics_url()` (loopback `127.0.0.1` / `localhost` only, no userinfo, `follow_redirects=False`).

---

## 4. New Scenario Parity & Verification Checklist

Whenever adding or modifying a scenario:

- [ ] **Offline Engine**: Scenario registered in `src/engine/m<N>Trace.ts` (`M0–M7`) and `src/engine/traceRegistry.ts`, with deterministic `tMs`, `pdu`, `codeRef`, `narrationTh`, and SPEC Guardrail #10 (`SIM/MOCK ≠ PROD GPU SLA`).
- [ ] **Offline-First 0 Errors**: In `Offline Sim` mode, `TopologyCanvas.tsx` and `TraceInspectorDock.tsx` (`Code X-Ray`) make **zero** network calls to `:8787` and produce **0 console errors**.
- [ ] **Python Parity (M1/M4/M5/M6) & Bridge Labs (`m7-verify`)**: Matching scenario branch added in `bridge/tracers/m<N>_tracer.py` executing real handbook Python classes/functions and matching node IDs (for M7 static verification, Bridge allowlists `m7-verify` via `VERIFY_MODE=static bash labs/m7-cluster-training/verify_m7.sh`).
- [ ] **Tests**:
  - Vitest assertions in `src/engine/traceEngines.test.ts`
  - Pytest assertions in `bridge/test_bridge.py` (including path traversal / SSRF guard checks if endpoints touched)
  - Playwright E2E assertions in `tests/packet-tracer.spec.ts` or `tests/phase3-bridge.spec.ts`
- [ ] **Full Gates**:
  ```bash
  export PATH="$HOME/.local/bin:$PATH" && pnpm check:ai && pnpm verify:all
  ```
- [ ] **Visual QA**: Check Desktop `1440×900` and Mobile `390×844` in Dark and Light modes (`overflow: false`, 0 console errors).
