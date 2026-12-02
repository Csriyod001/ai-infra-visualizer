---
name: webapp-visual-qa
description: >-
  Use after changing any UI or simulator to verify it in a real browser: static checks, live rendering, console/network errors, responsive and a11y checks, then self-heal.
---

# Closed-Loop Visual QA Standard

## 1. Six-Dimension QA Matrix

Every release or UI/simulator change must be verified across all **6 dimensions**:

| # | Dimension | Verification Scope | Pass Criteria |
|---|---|---|---|
| **1** | **Reader & SSOT Content (M0–M7)** | Markdown, tables, fenced code + Copy button, KaTeX math, every Mermaid diagram (M0–M7), ToC jump & scroll-sync | 0 broken math/Mermaid blocks; exact formula parity with `../handbook/SPEC_AND_STYLE_GUIDE.md` & Python labs |
| **2** | **Interactive Simulators, Packet Tracer & Topology (M0–M7)** | Every preset, slider, toggle, chaos switch, Canvas Play/Pause/Step/Reset, `@xyflow/react` Topology, Packet Tracer & Node Inspector, 34 Interview Cards, Live Bridge (`m7-verify` & tracers) | Every control updates state deterministically; no `NaN`/`Infinity`; 60fps-feel; graceful offline bridge fallback |
| **3** | **Global UX & Persistence** | `Ctrl+K` Search modal (hit + empty query), Resizable Split-Pane drag & keyboard, Dark/Light theme toggle, `localStorage` reload persistence | State survives full page reload; split-pane clamps cleanly without collapse |
| **4** | **Responsive & Visual Craft** | Desktop (`1440×900`) and Mobile (`390×844`) in both Dark & Light themes | 0 horizontal overflow (`scrollWidth <= clientWidth`), legible Thai line-height, `tabular-nums` alignment |
| **5** | **Accessibility (WCAG AA)** | Keyboard-only navigation (`Tab`/`Shift+Tab`/`Enter`/`Esc`), visible focus rings, ARIA labels/roles, color contrast, `prefers-reduced-motion` | Contrast ≥ 4.5:1 (normal text) / ≥ 3:1 (large text & UI controls); 0 focus traps; all inputs labelled |
| **6** | **Runtime, Security & Performance** | Browser Console, Network, `dangerouslySetInnerHTML` sanitization (KaTeX/Mermaid), rAF/Observer cleanup, Bundle size & LCP | 0 console errors, 0 React warnings, 0 pageerrors, 0 failed network requests, LCP < 2.5s, no rAF/listener leaks |

## 2. Severity Rubric (P0 / P1 / P2 / P3)

| Severity | Label | Definition & Action |
|---|---|---|
| **P0** | **Blocker** | App crash / blank screen, XSS or unsanitized HTML injection, formula/SSOT discrepancy vs Python labs, broken core navigation, typecheck/build failure, or runtime console/pageerror. **Must fix immediately before merge.** |
| **P1** | **Major** | Broken simulator control/preset/toggle, broken Mermaid/KaTeX rendering, broken search/topology/persistence, WCAG AA blocker or focus trap, mobile layout overflow/clipping, memory or `requestAnimationFrame`/Observer leak. **Must fix in current cycle.** |
| **P2** | **Minor** | Boundary/edge-case bug (0, negative, extreme max, invalid Thai ID checksum, empty search, invalid Mermaid syntax), minor contrast/spacing flaw, suboptimal bundle chunking / LCP warning, non-fatal React warning. **Must fix in QA sweep.** |
| **P3** | **Polish** | Cosmetic micro-alignment, copy polish, optional ergonomic enhancement. **Log and fix opportunistically.** |

## 3. Closed-Loop QA Workflow

Follow this strict closed loop — never stop after merely reporting bugs:

```
Find (Code Review + Live Browser QA)
  → Triage (Classify P0 / P1 / P2 / P3 with logs & screenshots)
  → Fix (Resolve all P0, P1, and P2 defects cleanly)
  → Write Regression Test (Vitest unit/boundary + Playwright E2E)
  → Re-verify in Live Browser (0 errors, fresh screenshots)
```

### Concrete Execution Checklist
1. **Docs first**: for library APIs (React 19, Tailwind v4, `@xyflow/react`, Vite 8) consult Context7 MCP rather than guessing.
2. **Static Gate**: `export PATH="$HOME/.local/bin:$PATH" && pnpm typecheck && pnpm test --run && pnpm build`.
3. **Preview Server**: `pnpm preview --port 4173 --host 127.0.0.1` (serve built production bundle).
4. **Live Browser Inspection**: Use Browser Subagent / Playwright MCP / Chrome DevTools (`chrome-devtools`, `a11y-debugging`, `debug-optimize-lcp`, `memory-leak-debugging`) across Desktop (`1440×900`) and Mobile (`390×844`), Dark & Light modes.
5. **Regression & Full Gate**: Add Vitest + Playwright tests covering every fixed bug and edge case, then run:
   `export PATH="$HOME/.local/bin:$PATH" && pnpm typecheck && pnpm test --run && pnpm build && pnpm test:e2e`.
6. **SSOT Non-Regression**: Verify `../handbook/` has zero modifications.
