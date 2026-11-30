---
name: ui-reviewer-audit
description: >-
  Independent UI/UX & motion audit gate after any UI, CSS, or simulator change. Runs static checks (typecheck, lint, Vitest parity), Anti-Slop diff review against DESIGN.md and docs/components.md, animation review, and live /browser checks at 390px and 1440px in Dark and Light modes before issuing PASS/FAIL.
---

# UI Reviewer Audit (Independent Quality Gate)

Run this 5-step audit after completing any Phase or UI/CSS change. Do not waive failures—report every finding clearly and fix P0/P1 issues before marking the task complete.

## Step 1: Static & Engine Parity Gate
Run the combined verification command:
```bash
export PATH="$HOME/.local/bin:$PATH" && pnpm check:ai && pnpm build
```
- **Pass criteria:** `0` TypeScript errors, `0` ESLint errors (`anti-slop/no-transition-all`, `anti-slop/no-hardcoded-hex`), `100%` Vitest engine parity tests passing, and clean Vite production build.

## Step 2: Anti-Slop Diff Review
Inspect `git diff` against `DESIGN.md` and `docs/components.md`:
1. **SSOT & Engine Integrity:** Zero edits to `/home/non/labs/ai-infra/handbook/` and zero formula changes in `src/engine/*`.
2. **Card-in-Card Check:** No nested `Card` inside `Card` or redundant bordered boxes; Visualizer Stage uses `1px` hairline dividers (`border-border`) and surface steps.
3. **Interactive vs Telemetry Separation:** Clickable controls (buttons, segmented switches, steppers, selects) have tactile surface/border/hover/active states; read-only telemetry (`Badge`, `MetricStrip`) never looks like a clickable pill button.
4. **2-Level Radius & Border-First Depth:** Only `--radius-control` (`6px`) and `--radius-container` (`10px`) used; no resting `shadow-sm`/`shadow-xs` on cards/panels.
5. **One Component Per Job:** No raw `<input type="number">`, raw `<select>`, or inline `--tone-*` copy-paste in feature components; uses `docs/components.md` primitives.
6. **Test Contracts:** All existing `data-testid` attributes preserved.

## Step 3: Motion & Animation Review
Cross-check changed files against `.agents/skills/review-animations/SKILL.md` and `.agents/rules/motion-spec.md`:
- Zero `transition-all` anywhere.
- Only compositor-friendly or targeted properties (`transition-colors`, `transition-transform`, `transition-opacity`, `motion` spring presets).
- `prefers-reduced-motion` respected on all CSS/Motion/Canvas/ReactFlow animations.
- Zero decorative animations with no instructional or state-feedback value.

## Step 4: Live Browser Audit (`/browser` at 390px & 1440px)
Start `pnpm preview --port 4173 --host 127.0.0.1` (or dev server) and inspect with the `browser` subagent at **Desktop (`1440×900`)** and **Mobile (`390×844`)** in **both Dark and Light modes**:
- **Console & Network:** `0` console errors, `0` page errors, `0` failed network requests (`status >= 400`).
- **Mobile Tap Targets (`390×844`):** Interactive controls `>= 40px` (`36px` absolute minimum in dense toolbars); switches wrapped in `>= 40px` label rows.
- **Overflow & Truncation:** `0` document/pane horizontal overflow (`scrollWidth <= clientWidth`), no unintended multi-line header wraps, no clipped labels or truncated status text.
- **Scrollbars & Contrast:** Thin themed scrollbars (`6px`), crisp Light Mode surface contrast (Canvas vs Surface vs Active), `font-mono tabular-nums` on simulator numbers.

## Step 5: Verdict Report
Output a structured report:
- **Verdict:** `PASS` or `FAIL`
- **Checks:** `pnpm check:ai` + `pnpm build` results, `git diff` Anti-Slop checklist, Animation check, Browser check (`390px` & `1440px`, Dark & Light)
- **Findings:** List any `P0` (Blocker), `P1` (Major), `P2` (Minor), `P3` (Polish) items with file/line references and captured screenshot paths.
