---
name: ui-reviewer-audit
description: >-
  Independent UI/UX & motion audit gate after any UI, CSS, or simulator change. Runs static checks (typecheck, lint, Vitest parity), Anti-Slop diff review against DESIGN.md and docs/components.md, Vercel Web Design Guidelines audit, animation review, and live /browser checks at 390px and 1440px in Dark and Light modes before issuing PASS/FAIL.
---

# UI Reviewer Audit (Independent Quality Gate)

Run this 6-step audit after completing any Phase or UI/CSS change. Do not waive failures—report every finding clearly and fix P0/P1 issues before marking the task complete.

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

## Step 3: Web Design Guidelines Audit (Vercel `web-design-guidelines`)
Cross-check changed UI files against `.agents/skills/web-design-guidelines/SKILL.md` and `.agents/skills/web-design-guidelines/references/command.md`:
- **Accessibility & Semantics:** Icon-only buttons have `aria-label`; decorative icons have `aria-hidden="true"`; forms/inputs have `<label>` or `aria-label`; semantic `<button>`/`<a>` used instead of clickable `<div>`/`<span>`; `aria-live="polite"` on async status/validation updates.
- **Focus & Keyboard:** Visible `:focus-visible` ring on every interactive control; sticky headers/overlays never obscure focused elements; modals/drawers trap or manage focus cleanly.
- **Forms & Content Handling:** `spellCheck={false}` on code/URL inputs; `truncate` / `break-words` / `min-w-0` on flex children; explicit empty/error states with actionable next steps; `…` instead of `...`; `tabular-nums` on numeric comparisons.
- **Touch & Dark Mode:** `overscroll-behavior: contain` on modals/drawers; `touch-action: manipulation` where helpful; `color-scheme: dark` on `.dark` root; zero `outline-none` without replacement.

## Step 4: Motion & Animation Review
Cross-check changed files against `.agents/skills/review-animations/SKILL.md`, `.agents/skills/review-animations/STANDARDS.md`, and `.agents/rules/motion-spec.md`:
- Zero `transition-all` anywhere.
- Only compositor-friendly or targeted properties (`transition-colors`, `transition-transform`, `transition-opacity`, `motion` spring presets); sub-300ms UI animations (drawers/modals up to 500ms); custom `ease-out` curves (never `ease-in`).
- Origin-aware popovers/dropdowns (`transform-origin`), never `scale(0)` (start from `scale(0.9–0.97)` + `opacity`), interruptible transitions/springs.
- `prefers-reduced-motion` respected on all CSS/Motion/Canvas/ReactFlow animations.
- Zero decorative animations with no instructional or state-feedback value.

## Step 5: Live Browser Audit (`/browser` at 390px & 1440px)
Start `pnpm preview --port 4173 --host 127.0.0.1` (or dev server) and inspect with the `browser` subagent at **Desktop (`1440×900`)** and **Mobile (`390×844`)** in **both Dark and Light modes**:
- **Console & Network:** `0` console errors, `0` page errors, `0` failed network requests (`status >= 400`).
- **Mobile Tap Targets (`390×844`):** Interactive controls `>= 40px` (`36px` absolute minimum in dense toolbars); switches wrapped in `>= 40px` label rows.
- **Overflow & Truncation:** `0` document/pane horizontal overflow (`scrollWidth <= clientWidth`), no unintended multi-line header wraps, no clipped labels or truncated status text.
- **Scrollbars & Contrast:** Thin themed scrollbars (`6px`), crisp Light Mode surface contrast (Canvas vs Surface vs Active), `font-mono tabular-nums` on simulator numbers.

## Step 6: Verdict Report
Output a structured report:
- **Verdict:** `PASS` or `FAIL`
- **Checks (4 Axes):**
  1. Static & Engine Parity (`pnpm check:ai && pnpm build`)
  2. Anti-Slop (`DESIGN.md` / `docs/components.md`) + Vercel `web-design-guidelines`
  3. Motion (`review-animations` / `motion-spec.md`)
  4. Live Browser (`390×844` & `1440×900`, Dark & Light)
- **Findings:** List any `P0` (Blocker), `P1` (Major), `P2` (Minor), `P3` (Polish) items with `file:line` references and captured screenshot paths.
