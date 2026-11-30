---
trigger: glob
globs: src/**/*.{tsx,css}
---

# UI Craft & Anti-Slop Guardrails

When creating or editing any file matching `src/**/*.{tsx,css}`:

1. **Read First:** Follow `DESIGN.md` and `docs/components.md` strictly.
2. **Preserve Engine & SSOT:** NEVER modify simulation formulas in `src/engine/*` or files in `/home/non/labs/ai-infra/handbook/`. Keep all existing `data-testid` attributes intact.
3. **Two-Level Radius & Border-First Depth:**
   - Controls (buttons, inputs, badges, tabs, selects): `6px` (`--radius-control`).
   - Containers (panels, code blocks, dialogs): `10px` (`--radius-container`).
   - No resting `shadow-sm` / `shadow-xs` on cards or panels; use `1px` `border-border` hairlines and surface steps. Never nest `Card` inside `Card`.
4. **Interactive vs. Telemetry Separation:**
   - Clickable presets/configs/actions must look tactile (`Button` / `Tabs` / `Select` / `NumericStepper`), never styled like flat status pills.
   - Read-only telemetry (`Badge`, `MetricStrip`, `StatusBanner`) must never have hover lift or button styling.
   - Use `font-mono tabular-nums` on every numeric readout in simulators.
5. **No Raw HTML Controls or Inline Tone Boilerplate:**
   - Do not use raw `<input type="number">` or raw `<select>` in feature components—use `NumericStepper` and `Select`.
   - Do not repeat inline `border-[var(--tone-*)] bg-[var(--tone-*)]` strings—use `Badge` or `StatusBanner` `tone` props.
6. **Colors & Scrollbars:**
   - Zero hardcoded hex colors in TSX (enforced by ESLint `anti-slop/no-hardcoded-hex`). Use CSS OKLCH tokens from `src/index.css`. Zero AI purple/indigo gradients.
7. **Mobile Touch Ergonomics (`390px`):**
   - Interactive controls must be `>= 40px` height (`36px` floor in dense toolbars); wrap switches in `min-h-[40px]` rows.
   - Ensure `0` horizontal document overflow and no multi-line wrapping of short control labels.
