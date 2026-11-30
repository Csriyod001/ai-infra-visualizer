# DESIGN.md — AI Infra Interactive Visualizer

> **Status:** Authoritative Design System Specification (Pre-Phase 0)  
> **Scope:** All UI, layout, typography, color tokens, motion, and responsive behavior in `src/`.  
> **Non-Negotiable:** Formula parity in `src/engine/*` and read-only SSOT in `../handbook/` are untouched by visual changes.

---

## 1. Design Identity: "Technical Editorial + Precision Instrument Panel"

This application serves two distinct cognitive modes side-by-side. Never blend them into generic SaaS rounded cards:

1. **Reader Pane — Technical Editorial (Stripe / Vercel Docs):**
   - Calm, high-legibility Thai + English technical prose (`65–72ch` measure, `line-height: 1.85`).
   - Generous vertical breathing room between headings, callouts, KaTeX math blocks, and fenced code blocks.
   - Wide Markdown tables render inside a clean horizontal scroll frame with subtle edge-fade cues so `390px` mobile and `566px` desktop columns never feel broken.
2. **Visualizer Stage — Precision Instrument Panel (Linear / Grafana):**
   - Dense, scannable engineering telemetry separated by **`1px` hairline dividers (`--border`)** and **subtle surface steps**—never card-inside-card "box soup".
   - One unified stage header (no duplicate simulator title inside the child component).
   - Every simulation state change is backed by deterministic numbers (`font-mono tabular-nums`) and an explanatory caption.

---

## 2. OKLCH Semantic Color System (Dark Default + Light Mode)

All colors MUST be consumed via CSS custom properties in `src/index.css`. **Hardcoded hex colors in `.tsx` components are banned** (enforced by ESLint, with the sole exception of Mermaid's `themeVariables` config). **AI purple/indigo gradients are banned.**

### 2.1 Surface & Ink Tokens

| Token | Role | Light Mode (`:root`) | Dark Mode (`.dark`, default) |
|---|---|---|---|
| `--background` | App canvas / outer frame | `oklch(0.965 0.005 248)` | `oklch(0.145 0.022 258)` |
| `--card` (`--surface`) | Primary panel / reader / stage surface | `oklch(1.000 0.000 0)` | `oklch(0.185 0.024 256)` |
| `--secondary` (`--surface-elevated`) | Interactive control fill, table header, hover | `oklch(0.935 0.008 248)` | `oklch(0.235 0.026 254)` |
| `--surface-active` | Active nav row, active segmented tab, selected node | `oklch(0.905 0.028 228)` | `oklch(0.275 0.042 232)` |
| `--popover` | Floating dialogs & drawers | `oklch(1.000 0.000 0)` | `oklch(0.205 0.025 256)` |
| `--foreground` | Primary body & heading ink | `oklch(0.185 0.025 258)` | `oklch(0.945 0.008 248)` |
| `--muted-foreground` | Secondary labels, captions, metadata | `oklch(0.455 0.022 252)` | `oklch(0.695 0.020 250)` |
| `--border` | Default `1px` hairline divider | `oklch(0.875 0.012 248)` | `oklch(0.295 0.024 254)` |
| `--border-strong` | Tactile control border & active divider | `oklch(0.765 0.018 248)` | `oklch(0.385 0.028 252)` |
| `--primary` | Primary action & editorial link accent | `oklch(0.505 0.145 232)` | `oklch(0.755 0.140 222)` |
| `--primary-foreground` | Text on `--primary` | `oklch(0.990 0.002 248)` | `oklch(0.145 0.025 258)` |
| `--ring` | Keyboard `:focus-visible` outline | `oklch(0.505 0.145 232)` | `oklch(0.755 0.140 222)` |
| `--code-bg` | Code blocks & terminal verify strip | `oklch(0.945 0.007 248)` | `oklch(0.125 0.020 258)` |

> **Light Mode Layer Contrast Rule:** Canvas (`0.965`) → Surface (`1.000`) → Elevated (`0.935`) → Active (`0.905` tinted) must always remain visibly distinct. Never stack `--card` (`1.000`) on `--card` (`1.000`) with faint borders.

### 2.2 Semantic Telemetry Tones (WCAG AA >= 4.5:1 Text, >= 3:1 UI)

Never rely on color alone—pair semantic tones with icons, labels, or explicit state text (`SAFE`, `OOM`, `429 SHED`, `PII MASKED`).

| Tone | Meaning | Light Ink / Fill / Border | Dark Ink / Fill / Border |
|---|---|---|---|
| **Cyan** | Compute, active node, selected module | `oklch(0.48 0.14 232)` / `10%` / `32%` | `oklch(0.76 0.14 222)` / `14%` / `36%` |
| **Emerald** | Healthy, cache hit, pass, Bridge Live | `oklch(0.46 0.13 162)` / `10%` / `32%` | `oklch(0.76 0.14 162)` / `14%` / `36%` |
| **Amber** | Warning, batch tier, sheddable, Mock caveat | `oklch(0.52 0.15 68)` / `10%` / `32%` | `oklch(0.80 0.15 78)` / `14%` / `36%` |
| **Rose** | OOM, chaos trigger, HTTP 429/503, Auto-Fail | `oklch(0.50 0.19 18)` / `10%` / `32%` | `oklch(0.72 0.17 16)` / `14%` / `36%` |

---

## 3. Interactive Control vs. Read-Only Telemetry

Users must tell **at a glance** what can be clicked versus what is live status:

| Property | Interactive Controls (`Button`, `Stepper`, `Select`, `Segmented Tab`, `Toggle Row`) | Read-Only Telemetry (`Badge`, `MetricStrip`, `StatusBanner`, Metadata) |
|---|---|---|
| **Surface** | Tactile elevated fill (`--secondary` or `--primary`) | Transparent, flat `--card`, or subtle `10%–14%` semantic tint |
| **Border** | Crisp `1px` `--border-strong` (darkens/brightens on hover) | Hairline `--border` divider or `1px` semantic border (no hover reaction) |
| **Shape** | `--radius-control` (`6px`) — never oversized rounded pills | Compact `--radius-control` (`6px`) or borderless inline cell |
| **Feedback** | Hover surface shift, `active:scale-[0.98]` (buttons), `:focus-visible` ring | `cursor-default`, zero hover lift, zero pointer feedback |

---

## 4. Typography, Radius, Depth & Scrollbars

- **Font Stack:**
  - `--font-sans`: `"Noto Sans Thai Variable", "Noto Sans Thai", "Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif`
  - `--font-mono`: `"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
- **Numeric Precision:** Every numeric readout, percentage, latency, memory size, and counter in Simulators & TopBar progress MUST use `font-mono tabular-nums`.
- **Two-Level Border Radius (Strict):**
  - `--radius-control: 6px` (`rounded-[6px]`) — buttons, inputs, steppers, selects, badges, segmented tabs, inline code.
  - `--radius-container: 10px` (`rounded-[10px]`) — top-level stage panels, callout blocks, code blocks, Mermaid frames, modals.
  - *(Exception: circular switch thumbs / radio indicators remain `rounded-full`.)*
- **Border-First Depth:** Resting panels, sidebar items, and telemetry rows use **`1px` borders with `shadow-none`**. Shadows are reserved strictly for floating overlays (`Dialog`, mobile drawer).
- **Custom Themed Scrollbars:** Thin `6px` scrollbars (`scrollbar-width: thin` + `::-webkit-scrollbar` thumb using `--border-strong` on transparent track) in both Dark and Light modes. Zero raw OS white scrollbars.

---

## 5. Responsive, Touch & Motion Standards

- **Mobile (`390×844`) Tap Targets:**
  - Primary interactive controls (TopBar buttons, Stage tabs, Preset/Config buttons, Steppers, Selects): **`>= 40px` height** (`36px` absolute floor in ultra-dense toolbars).
  - Binary switches: never render bare `14px` switches; wrap every switch inside a full-width label row with **`min-h-[40px]`**.
- **Desktop (`1440×900`) 3-Pane Balance:**
  - Controls inside the Visualizer Stage (`~500px` wide) must use responsive `2×2` or stacked layouts instead of squeezing 4-column grids that force labels into multi-line vertical stacks.
- **Motion Discipline:**
  - **Zero `transition-all`**. Use targeted `transition-colors` or `transition-transform` (`150ms–200ms`).
  - Use `motion` (`motion/react`) with snappy spring presets (`stiffness: 420, damping: 32`) and `layoutId` for shared active indicators, gated by `prefers-reduced-motion`.

---

## 6. Module-Specific Structural Spec: M6 SiamShield

To eliminate cockpit overload and mobile truncation in `M6SiamShieldSim.tsx`:
1. **Persistent Top Summary Strip:** Always visible at the top of M6 regardless of active sub-tab — displays `Realtime TTFT`, `PII Leaks`, `Batch 429 Shed`, `KEDA Replicas`, and `5-DoD Score` (`tabular-nums`).
2. **3 Internal Sub-Tabs:**
   - **Tab 1 — `Perfect Storm`:** 4 chaos toggle rows (`>= 40px` touch rows), `Trigger Perfect Storm` primary action, routed backend + full wrapping masked prompt output (no `ellipsis` clipping).
   - **Tab 2 — `5-DoD Rubric`:** 5 rubric rows using shared `Select` (single-line, non-wrapping) + 3 Mandatory Auto-Fail toggle rows (`>= 40px`).
   - **Tab 3 — `29 Flashcards`:** Module filter (`All (29)` / `M1`–`M6`), mastery progress, Prev/Next navigation, and flip/reveal answer card.
3. **E2E Compatibility:** All existing `data-testid` attributes in M6 (and across M0–M5, TopBar, Sidebar, Modals) MUST be preserved intact.
