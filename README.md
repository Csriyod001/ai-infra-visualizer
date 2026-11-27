# AI Infrastructure Interactive Visualizer

Dual-pane interactive engineering handbook & explorable simulator platform for **AI Infrastructure & Platform Engineering (12-Week Curriculum, Modules M0–M6)**.

## Architecture

1. **Dual-Pane SSOT Reader (`src/lib/chapterLoader.ts`, `src/components/reader/`)**
   - Reads the authoritative handbook directly from `../handbook/chapters/00–06` (strictly **read-only SSOT**).
   - Renders CommonMark + GFM tables, KaTeX math (`remark-math` + `rehype-katex`), lazy-loaded Mermaid v12 diagrams, and full-text search (`Cmd/Ctrl+K`).
   - Bidirectional **Reader ↔ Visualizer Sync**: scrolling/jumping to headings updates the active section badge and suggests matching simulator presets (`src/lib/sectionPresets.ts`).

2. **7 Interactive Explorable Simulators (`src/engine/` + `src/components/simulators/`)**
   - **M0**: 16GB/32GB/L4 RAM Budget Planner (`25.2 GB` OOM Trap vs `6.36 GB` Mock Safe)
   - **M1**: 60fps Canvas Bounded Semaphore Queue (HTTP 429), Little's Law, `/healthz` vs `/readyz`, Cold-Start `24.7×`
   - **M2**: GQA VRAM Sizing (1:1 parity with `vram_calculator.py`), `--enforce-eager` Time-Slicing, 3-Tier Probes & Zero-Spare-GPU Deadlock
   - **M3**: PagedAttention 16-token Physical KV Blocks, APC, vLLM V1 `RECOMPUTE`, FinOps Unit Economics (`27.1%` break-even, `$0.33/1M`)
   - **M4**: Pre-Call PDPA Modulo-11 Masking, K8s GAIE v1 EPP Scoring `S(i)`, `stream_timeout: 3.0s` Failover
   - **M5**: DCGM `SM_ACTIVE`/`DRAM_ACTIVE`, Dual-Trigger KEDA (`Queue>5` & `KV>0.80`), `14.4×` Burn Rate, `INC-2026-1111` Timeline
   - **M6**: SiamShield AI Perfect Storm Mission Control, 5-DoD Capstone Rubric + 3 Auto-Fails, **29 Interview Defense Cards**

3. **Optional Local FastAPI Live Bridge (`bridge/`)**
   - Strictly optional (`127.0.0.1:8787`); the web app works 100% offline/static without it.
   - Probes canonical local ports (`:8000`, `:4000`, `:9090`, `:9400`, `:3000`), scrapes vLLM V1 `/metrics` (with loopback SSRF guard), runs allowlisted read-only Python labs, and verifies live Python-vs-TS VRAM parity.

---

## Quickstart

### 1. Standalone Web App (Static / Offline)
```bash
export PATH="$HOME/.local/bin:$PATH"
pnpm install
pnpm dev
```

### 2. Optional Local FastAPI Live Bridge
```bash
export PATH="$HOME/.local/bin:$PATH"
pnpm bridge:dev
```
Then click **Bridge** in the top bar → **Connect Bridge**.

### 3. Static Release / Subpath Build (e.g. GitHub Pages)
```bash
export PATH="$HOME/.local/bin:$PATH"
VITE_BASE_PATH=/ai-infra-visualizer/ pnpm build
```

---

## Verification Gates

```bash
export PATH="$HOME/.local/bin:$PATH"
pnpm verify:all
```
Runs in order:
1. `pnpm typecheck` (`tsc --noEmit`)
2. `pnpm test --run` (Vitest formula parity, markdown indexer, Phase 3 sync & 29 cards)
3. `pnpm bridge:test` (`uv run pytest -v` on FastAPI bridge)
4. `pnpm build` (Vite 8 Rolldown production build)
5. `pnpm test:e2e` (Playwright E2E across M0–M6, Mobile 390px, A11y, Standalone & Live Bridge)

## Engineering Guardrails
- **Read-Only SSOT**: Never modify `/home/non/labs/ai-infra/handbook/`.
- **Formula Parity**: All `src/engine/*` math matches `SPEC_AND_STYLE_GUIDE.md` and Python labs.
- **Guardrail #10 (Honesty)**: Never present Mock-pod metrics (`8–10s` boot, `~60ms` failover) as production GPU SLA (`35–75s` boot, `3.0–3.5s` failover).
