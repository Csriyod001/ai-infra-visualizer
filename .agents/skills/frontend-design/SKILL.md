---
name: frontend-design
description: >-
  Use when designing or restyling any UI in the visualizer: layout, typography, colors, theming, accessibility. Enforces the adaptive dual-context design (editorial reader + mission-control simulators) and avoids generic AI-template looks.
---

# Frontend Design (Adaptive Dual-Context)

- **Reading pane** (editorial): comfortable measure (65–75ch), generous line-height for Thai, clear heading hierarchy, KaTeX/code blocks well spaced.
- **Simulation pane** (mission control): dense, labelled telemetry, `tabular-nums` for all numbers, controls grouped (Play/Pause/Step/Speed/Reset), every animation explained by a caption.
- **Fonts**: `Noto Sans Thai`, `Inter`, `JetBrains Mono` with system fallbacks.
- **Palette**: dark default (`#0b1120`/`#111827`), light toggle (`#f8fafc`/`#ffffff`). Semantic: Cyan=compute/active, Emerald=healthy/cache hit, Amber=warning/batch/sheddable, Rose=OOM/chaos/429/alert. Never rely on color alone.
- **A11y**: WCAG AA contrast, full keyboard navigation, visible focus, `prefers-reduced-motion` respected.
- **Avoid**: default purple gradients, uniform rounded cards, decorative motion with no teaching value.
- Verify visually (see `webapp-visual-qa`) in both themes and at mobile + desktop widths.
