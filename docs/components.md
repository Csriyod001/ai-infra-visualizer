# Component Contract — One Component Per Job

> **Authoritative Reference:** Every UI element in `src/components/` must use these canonical primitives.  
> **Rule:** Never duplicate ad-hoc `--tone-*` badge classes, raw `<input type="number">`, raw `<select>`, or hand-rolled KPI boxes in feature/simulator files.

---

## 1. Shared Primitives (`src/components/ui/`)

| Component | Job | Mandatory Rules |
|---|---|---|
| **`Badge`** | Read-only status & metadata indicator | Supports `tone`: `"neutral" \| "cyan" \| "emerald" \| "amber" \| "rose"`. Flat `6px` radius, `cursor-default`, zero hover lift. Never use `Badge` for clickable actions. |
| **`StatusBanner`** | Inline guardrail, warning, or pass/fail notice | Supports `tone` (`cyan \| emerald \| amber \| rose`) + leading icon + `1px` semantic border. Replaces all inline `--tone-*` banner `<div>`s. |
| **`NumericStepper`** | Bounded numeric input for simulators | Replaces raw `<input type="number">`. Includes `-` / `+` touch buttons (`>= 36px`–`40px` height), `font-mono tabular-nums`, min/max clamping, and keyboard arrow support. |
| **`Select`** | Styled single-line dropdown | Replaces raw `<select>`. Uses `--radius-control` (`6px`), `min-h-[36px]` (`40px` on mobile), `whitespace-nowrap` value trigger so labels never wrap across 2 lines. |
| **`MetricStrip`** | Flat `1px`-divided KPI telemetry bar | Replaces nested KPI `Card` boxes in M1–M6. Renders 2–4 `MetricCell` items separated by `divide-x` / `divide-y` hairlines with `font-mono tabular-nums` values. |
| **`CopyButton`** | Clipboard copy with transient feedback | Shared copy trigger (icon + label + 1500ms `Copied` state). Replaces duplicated copy timers in `VisualizerStage`, `LiveBridgeModal`, and `CodeBlock`. |
| **`Button`** | Tactile interactive action trigger | Uses `transition-colors` / `transition-transform` (never `transition-all`), `--radius-control` (`6px`), tactile `active:scale-[0.98]`, `min-h-9` (`36px`) / `min-h-10` (`40px`) on mobile. |
| **`Switch`** | Binary toggle inside a touch-friendly row | Minimum `20px` track height; always paired with a full-width label row (`min-h-[40px]`) so mobile tap target is `>= 40px`. |
| **`Tabs`** | Segmented switcher (`Simulator \| Topology`, M6 sub-tabs, Bridge tabs) | Crisp `--surface-active` indicator (with optional `motion` `layoutId`), `min-h-9` (`36px`) trigger height. |
| **`Slider`** | Continuous parameter control | Includes explicit min/max range labels and `font-mono tabular-nums` live readout. |
| **`Input`** | Text / URL / Search field | Single-line `--radius-control` (`6px`), clean `:focus-visible` border highlight without double focus-ring artifacts. |
| **`Dialog`** | Modal overlay (`SearchModal`, `LiveBridgeModal`) | Uses `--radius-container` (`10px`) and overlay shadow (one of the two permitted shadow surfaces). |

---

## 2. Anti-Duplication Rules

1. **No Inline `--tone-*` Copy-Paste:** Feature components must pass `tone="cyan" | "emerald" | "amber" | "rose"` to `Badge` or `StatusBanner` rather than repeating `border-[var(--tone-...)] bg-[var(--tone-...)] text-[var(--tone-...)]`.
2. **No Card-in-Card Nesting:** Inside `VisualizerStage`, use flat hairline-divided sections (`border-t border-border`) instead of nesting `<Card>` inside `<Card>`.
3. **Preserve `data-testid`:** Every refactored component must forward or preserve all existing `data-testid` attributes required by Vitest and Playwright E2E tests.
