---
name: interactive-viz-architect
description: >-
  Use when building or changing an interactive simulator or diagram (React Flow topologies, Canvas/D3 animations, simulation engines, reader-to-visualizer sync) for modules M0–M7 (8 modules).
---

# Interactive Visualization Architect

## Patterns
1. **Engine/UI split**: pure deterministic TS engine in `src/engine/<module>.ts` (no React, seeded RNG), UI consumes it. Engine is unit-tested against Python lab vectors.
2. **Sim loop**: fixed timestep via `requestAnimationFrame` accumulator; controls Play/Pause/Step/Speed/Reset; state in Zustand.
3. **React Flow** (`@xyflow/react`): custom node types, animated edges for data flow, layout via dagre/elk when graph > ~8 nodes; memoize node components.
4. **Canvas/D3** for high-frequency visuals (KV blocks, request particles, timelines). Never thousands of DOM nodes.
5. **Reader ↔ Visualizer sync**: Zustand store holds `activeChapter`, `activeSection`, `simPreset`; clicking a section applies a preset, interacting with a sim highlights its section.
6. Every control has a caption explaining *why* the number changes (learning goal first).

See [module-viz-matrix.md](./references/module-viz-matrix.md) for the per-module specification.
