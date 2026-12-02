# Canonical Formulas & Test Vectors (Wave 10 SSOT)

## M2 VRAM (`vram_calculator.py` — Pure Binary `GiB`, `1 GiB = 1024^3` bytes)
- `L4_RAW_GIB = 24.00`, `L4_ECC_USABLE_GIB = 22.50`, `RTX4050_RAW_GIB = 6.00`
- `PRECISION_BYTES`: `fp32: 4.0`, `fp16/bf16: 2.0`, `fp8/int8: 1.0`, `int4_awq: 0.525`, `int4_raw: 0.50`
- `weights_bytes_per_replica`: for `int4_awq | fp8 | int8` with `unquantized_fp16_params_billion > 0`, `(P_fp16 * 1e9 * 2.0) + ((P_total - P_fp16) * 1e9 * B_param)`; else `P_total * 1e9 * B_param`. Divide by `1024^3` for `GiB`.
- `kv_bytes_per_token = int(2 * L * H_kv * d_head * B_kv)`
- `kv_cache_gib = (kv_bytes_per_token * S * C * replicas) / 1024^3`
- `overhead` per replica: `runtime_overhead_gib` if given; else `0.70` (`--enforce-eager`), `2.50` (`replicas == 1`), `2.20` (`replicas > 1` CUDA Graphs).
- `fits = total_vram_gib <= gpu_vram_gib * util`
- Per-replica KV solver: `avail_per_rep = max(0, (gpu_vram_gib * util)/replicas - weights_per_rep - overhead_per_rep)`, `max_concurrent_per_rep = floor(avail_per_rep * 1024^3 / (kv_bytes_per_token * S))`, `max_concurrent = max_concurrent_per_rep * replicas`.
- Catalog:
  - `meta-llama/Llama-3.1-8B-Instruct` (`8.03B`, `L=32`, `H_kv=8`, `d_head=128`, `unquantized_fp16=1.051B`)
  - `Qwen/Qwen2.5-7B-Instruct` (`7.62B`, `L=28`, `H_kv=4`, `d_head=128`, `unquantized_fp16=1.090B`)
  - `Qwen/Qwen2.5-3B-Instruct` (`3.09B`, `L=36`, `H_kv=2`, `d_head=128`, `unquantized_fp16=0.311B`)
  - `Qwen/Qwen2.5-0.5B-Instruct` (`0.494B`, `L=24`, `H_kv=2`, `d_head=64`, `unquantized_fp16=0.136B`)
- Canonical Vectors (`22.50 GiB` L4 ECC-usable unless noted):
  - Llama-3.1-8B FP16 (`S=8192, C=32, u=1.0` or `0.92`): `14.96 + 32.00 + 2.50 = 49.46 GiB` → OOM
  - Qwen2.5-7B BF16 (`S=8192, C=16, u=0.85`): `14.19 + 7.00 + 2.50 = 23.69 GiB` → OOM (`Max C=5`)
  - Qwen2.5-7B AWQ (`S=4096, C=32, u=0.92`): `5.22 + 7.00 + 2.50 = 14.72 GiB` → FITS (`Max C=59`)
  - Qwen2.5-7B FP8 W+KV (`S=4096, C=32, u=0.92`): `8.11 + 3.50 + 2.50 = 14.11 GiB` → FITS (`Max C=92`, `28,672 B/tok`)
  - Qwen2.5-3B AWQ RTX 4050 (`6.00 GiB, FP8 KV, S=2048, C=8, u=0.85, eager`): `1.94 + 0.28 + 0.70 = 2.92 GiB` → FITS (`Max C=70`)
  - 4× Time-Sliced Qwen2.5-0.5B Eager (`S=2048, C=8, u=0.80, 4 reps, eager`): `3.68 + 0.75 + 2.80 = 7.23 GiB` → FITS (`Max C=122/rep, 488 total`; vs `8.80 GiB` CUDA Graph overhead)
  - `profile_run` KV pool: BF16 (`u=0.85, ov=1.80`) = `3.135 GiB` (`~58,700 tok`) vs AWQ (`u=0.92, ov=1.66`) = `13.82 GiB` (`258,773 tok` = `4.41×`).

## M3 Roofline & FinOps (`run_benchmark_suite.sh`)
- L4 300 GB/s GDDR6 Roofline:
  - BF16 (`15.24 GB` / `14.19 GiB`): decode floor `50.8 ms/tok`; Config A (`C=1` ITL `55.5 ms` FAIL `>30ms`; `C=16` `225 tok/s` → `174.9% BE`; `C=32` TTFT `6,120 ms`, ITL `96.0 ms`, `315 tok/s`, `100.0%` KV); Config B (`BF16+APC`, `C=32` `475 tok/s`, `82.8% BE`)
  - AWQ (`5.60 GB` / `5.22 GiB`): decode floor `18.67 ms/tok`; Config C (`C=32` TTFT `640.0 ms`, ITL `23.8 ms`, `1,450.0 eff tok/s` (~1320 dec + ~130 pref), `5.5%` KV, `89.4%` hit)
  - FP8+FP8KV (`~8.11 GiB`, `28 KiB/tok`): decode floor `~27.0 ms/tok`; Config D (`C=32` TTFT `680.0 ms`, ITL `29.2 ms`, `1,040.0 tok/s`, `3.3%` KV, `89.4%` hit, `37.8% BE`)
- FinOps vs `$0.60/1M` Managed API:
  - `1× L4 ($0.85/hr)`: Config C break-even `27.1%`; `@ 50% util` = `$0.33/1M` (`-45.7%` savings)
  - `2× L4 Warm-Standby HA ($1.70/hr)`: break-even `54.3%`; `@ 50% util` = `$0.65/1M`; `@ 80% util` = `$0.41/1M` (`-32.2%`)
  - Note: `+15–25%` Platform TCO; 2026 serverless 7B APIs range `$0.05–$0.20/1M` (self-hosted L4 is primarily a PDPA/sovereignty + sustained-volume win).

## M4 PDPA & GAIE `v1.0.0` (`pdpa_guardrail.py`, `inference-extension-v1.yaml`)
- `normalize_text`: Unicode `NFKC`, strip zero-width `[\u200b\u200c\u200d\ufeff]`, fold Thai digits `๐-๙` → `0-9`, dashes `–—−` → `-`.
- Thai ID regex uses digit boundaries `(?<!\d)...(?!\d)` (catches contiguous Thai e.g. `เลขบัตร1100701234561ครับ`).
- Hooks: `async_pre_call_hook` (input) + `async_post_call_success_hook` (`post_call` non-streaming output); prod defense-in-depth pairs Layer-1 Regex with Layer-2 NER (Presidio/WangchanBERTa) + Layer-3 SSE 24-char lookbehind buffer.
- GAIE `v1.0.0`: `InferencePool` (`inference.networking.k8s.io/v1`) + `InferenceObjective` (`inference.networking.x-k8s.io/v1alpha2`, singular `spec.poolRef`, header `x-gateway-inference-objective`, double-proxy `ai-inference-gateway:8080/v1`, ~1–2 ms hop).
- EPP Score: `S = 2.0·hit − 3.0·(Q/32) − 2.5·KV`; Sheddable → `429` if all pods `KV >= 0.85`.

## M5 Observability & KEDA (`prometheus-alert-rules.yaml`, `keda-vllm-scaledobject.yaml`, `trigger_incident.py`)
- KEDA: `t1 = ceil(waiting/5)` (`waiting>0` else `min`), `t2 = ceil(replicas·kv/0.80)`, `desired = min(3, max(1, t1, t2))`. Vector: `(1, 18, 0.94) → t1=4, t2=2, desired=3`.
- Scale-down damping: `scaleDown.stabilizationWindowSeconds: 300` (governs `3→1`, `1 pod/60s`) vs `cooldownPeriod: 120` (governs `1→0` only).
- DCGM Hardware Fault Alerts: `NvidiaGPUXidErrorCritical` (`DCGM_FI_DEV_XID_ERRORS > 0`), `NvidiaGPUECCDoubleBitErrorCritical` (`increase(DCGM_FI_DEV_ECC_DBE_VOL_TOTAL[5m]) > 0`), `NvidiaGPUClockThrottleWarning` (`DCGM_FI_DEV_CLOCK_THROTTLE_REASONS > 0`).

## M6 SiamShield (`siamshield_simulator.py`, Ch06)
- `kv_pool = 22.50 * 0.92 - 5.22 - 1.66 = 13.82 GiB` (`258,773 tok`, `4.41×` vs BF16 `3.135 GiB`); `1× L4 BE = 27.1%` (`-45.7%` @ 50%), `2× HA BE = 54.3%`.
- `T_step(2048) ≈ 260–380 ms` on L4 (121 TFLOPS, ~31.1 TFLOPs) vs `T_step(256) ≈ 32–48 ms`.
- Rule 10 latency split: Transient failover TTFT `~3.1–3.6s` (`3.0s stream_timeout` + secondary prefill) vs Post-failover steady-state `640.0 ms` (ITL `23.8 ms`).
