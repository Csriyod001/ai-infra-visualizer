---
name: webapp-visual-qa
description: >-
  Use after changing any UI or simulator to verify it in a real browser: static checks, live rendering, console/network errors, responsive and a11y checks, then self-heal.
---

# Closed-loop Visual QA

1. **Docs first**: for library APIs (React 19, Tailwind v4, @xyflow/react, Vite) query the Context7 MCP rather than guessing.
2. **Static**: `export PATH="$HOME/.local/bin:$PATH"; pnpm typecheck && pnpm test --run && pnpm build`.
3. **Run**: `pnpm preview --port 4173` (or `pnpm dev`).
4. **Live inspect**: Playwright MCP (accessibility snapshot, interactions) and/or Chrome DevTools plugin (console, network, performance, `a11y-debugging`, `debug-optimize-lcp`) or the `browser` subagent. Check both themes and mobile + desktop widths.
5. **Pass criteria**: 0 console errors/pageerrors, 0 failed requests, simulators respond to every control, 60fps-feel, keyboard reachable.
6. **Self-heal**: fix, rerun steps 2–5 until clean. Then `pnpm test:e2e`.
