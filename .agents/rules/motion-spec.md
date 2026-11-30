---
trigger: model_decision
description: Motion and animation standards for UI components, interactive tabs, modals, and simulators.
---

# Motion & Animation Spec

Follow `.agents/skills/review-animations/SKILL.md` and `.agents/skills/emil-design-eng/SKILL.md` for every UI transition or simulator animation:

1. **Zero `transition-all`:** Never use `transition-all` in any className (enforced by ESLint `anti-slop/no-transition-all`). Always target specific properties: `transition-colors`, `transition-transform`, or `transition-opacity` (`150ms–200ms`, `ease-out`).
2. **Compositor-Only Properties:** Animate only `transform` and `opacity` (plus `color`/`background-color`/`border-color` for hover/focus states). Never animate `width`, `height`, `top`, `left`, `margin`, or `padding` in UI transitions.
3. **`motion` (`motion/react`) Spring Presets:**
   - `snappy` (tabs, `layoutId` active indicator, toggles): `{ type: "spring", stiffness: 450, damping: 34, mass: 0.8 }`
   - `tactile` (button press): `whileTap={{ scale: 0.98 }}`
   - `gentle` (drawers, panels): `{ type: "spring", stiffness: 320, damping: 32 }`
4. **Purposeful Motion Only:** Every animation must communicate state change, spatial continuity (`layoutId`), or simulation physics (Canvas/SVG). Zero decorative entrance fades on static cards.
5. **Reduced Motion:** Always respect `prefers-reduced-motion: reduce` (via `MotionConfig reducedMotion="user"` or media query checks in Canvas/ReactFlow).
