# AGENTS.md — AI Infra Interactive Visualizer

## Hard rules
1. **Read-only SSOT**: NEVER modify `/home/non/labs/ai-infra/handbook/`. Content and formulas are read from `../handbook/` only. A PreToolUse hook enforces this.
2. **Formula parity**: every engine in `src/engine/` must match `../handbook/SPEC_AND_STYLE_GUIDE.md` and the Python labs (`vram_calculator.py`, `mock_vllm_server/app.py`, `pdpa_guardrail.py`, `trigger_incident.py`, `siamshield_simulator.py`), proven by Vitest tests with the Python numbers as vectors.
3. **Honesty**: never present Mock-pod numbers as production vLLM GPU SLA (SPEC guardrail #10).

## Stack
Vite, React 19, TypeScript strict, Tailwind v4, shadcn/ui, `@xyflow/react`, D3/Canvas, Motion, KaTeX, Mermaid, Zustand, Vitest, Playwright.

## Performance
60fps target. High-frequency particles/blocks → Canvas or memoized SVG; never thousands of React DOM nodes. Fixed-timestep sim loops with Play/Pause/Step/Speed/Reset.

## Toolchain (WSL2)
Always use Linux Node: `export PATH="$HOME/.local/bin:$PATH"` (never `/mnt/c/.../nodejs`). Package manager: pnpm.

## Definition of done
`pnpm typecheck && pnpm test --run && pnpm build` pass, plus live check (Playwright MCP / Chrome DevTools plugin / browser subagent) with 0 console errors.

## Skills (`.agents/skills/`)
frontend-design · interactive-viz-architect · ai-infra-ssot · webapp-visual-qa
