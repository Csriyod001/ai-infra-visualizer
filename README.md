# AI Infrastructure Interactive Visualizer

Dual-pane interactive engineering handbook & explorable simulator platform for **AI Infrastructure & Platform Engineering (8 Chapters: 12-Week Curriculum M0–M6 + Block 7 Extension M7)**.

## Architecture

1. **Dual-Pane SSOT Reader (`src/lib/chapterLoader.ts`, `src/components/reader/`)**
   - Reads the authoritative handbook directly from `../handbook/chapters/00–07` (8 chapters, strictly **read-only SSOT**).
   - Renders CommonMark + GFM tables, KaTeX math (`remark-math` + `rehype-katex`), lazy-loaded Mermaid v12 diagrams, and full-text search (`Cmd/Ctrl+K`).
   - Bidirectional **Reader ↔ Visualizer Sync**: scrolling/jumping to headings updates the active section badge and suggests matching simulator presets (`src/lib/sectionPresets.ts`).

2. **8 Interactive Explorable Simulators + Packet Tracer Workbench (`src/engine/` + `src/components/simulators/`)**
   - **M0**: 16GB/32GB/L4 RAM Budget Planner (`25.2 GB` OOM Trap vs `6.36 GB` Mock Safe)
   - **M1**: 60fps Canvas Bounded Semaphore Queue (HTTP 429), Little's Law, `/healthz` vs `/readyz`, Cold-Start `24.7×`
   - **M2**: GQA VRAM Sizing (1:1 parity with `vram_calculator.py`), `--enforce-eager` Time-Slicing, 3-Tier Probes & Zero-Spare-GPU Deadlock
   - **M3**: PagedAttention 16-token Physical KV Blocks, APC, vLLM V1 `RECOMPUTE`, FinOps Unit Economics (`27.1%` break-even, `$0.33/1M`)
   - **M4**: Pre-Call PDPA Modulo-11 Masking, K8s GAIE v1 EPP Scoring `S(i)`, `stream_timeout: 3.0s` Failover
   - **M5**: DCGM `SM_ACTIVE`/`DRAM_ACTIVE`, Dual-Trigger KEDA (`Queue>5` & `KV>0.80`), `14.4×` Burn Rate, `INC-2026-1111` Timeline
   - **M6**: SiamShield AI Perfect Storm Mission Control, 5-DoD Capstone Rubric + 3 Auto-Fails, **34 Interview Defense Cards**
   - **M7**: Kueue Cohort Borrowing (`gpu-shared-cohort`, 6/6 GPU, `33% → 100%`) & Priority 1000 Preemption (`PID-1 SIGTERM → os.replace() → exit 143`), Young-Daly Goodput (`T_opt = 120m`, `92.31%`) & Ring-AllReduce, Kubernetes DRA (`resource.k8s.io/v1` CEL `compareTo(quantity('20Gi')) >= 0`), Slurm 2-Node Xid 79 Drain & `--requeue`
   - **Packet Tracer Workbench (`M0–M7`)**: Deterministic offline traces (`m0Trace.ts`–`m7Trace.ts`), PDU Diff, Code X-Ray (`GET /api/handbook/file`), and non-invasive Python lab tracers (`M1/M4/M5/M6`).

3. **Optional Local FastAPI Live Bridge (`bridge/`)**
   - Strictly optional (`127.0.0.1:8787`); the web app works 100% offline/static without it.
   - Probes canonical local ports (`:8000`, `:4000`, `:9090`, `:9400`, `:3000`), scrapes vLLM V1 `/metrics` (with loopback SSRF guard), runs 5 allowlisted read-only Python/shell labs (`m0-env`, `m2-vram`, `m5-chaos`, `m6-capstone`, and `m7-verify` running `VERIFY_MODE=static bash labs/m7-cluster-training/verify_m7.sh`), executes Python Packet Tracers (`M1/M4/M5/M6`), serves read-only Code X-Ray snippets, and verifies live Python-vs-TS VRAM parity.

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
2. `pnpm test --run` (Vitest formula parity `M0–M7`, markdown indexer, Phase 3 sync & 34 cards)
3. `pnpm bridge:test` (`uv run pytest -v` on FastAPI bridge)
4. `pnpm build` (Vite 8 Rolldown production build)
5. `pnpm test:e2e` (Playwright E2E across M0–M7, Mobile 390px, A11y, Standalone & Live Bridge)

## Engineering Guardrails
- **Read-Only SSOT**: Never modify `/home/non/labs/ai-infra/handbook/`.
- **Formula Parity**: All `src/engine/*` math matches `SPEC_AND_STYLE_GUIDE.md` and Python labs.
- **Guardrail #10 (Honesty)**: Never present Mock-pod metrics (`8–10s` boot, `~60ms` failover) as production GPU SLA (`35–75s` boot, `3.0–3.5s` failover).
