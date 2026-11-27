# Canonical Formulas & Test Vectors

## M2 VRAM (`vram_calculator.py`)
- PRECISION_BYTES: fp32 4, fp16/bf16 2, fp8/int8 1, int4_awq 0.58, int4_raw 0.5
- kv_bytes_per_token = int(2·L·H_kv·d_head·B_kv)
- weights_gb = params_B·1e9·B_param·replicas / 1e9
- kv_gb = kv_bytes_per_token·S·C·replicas / 1e9
- overhead per replica: eager 0.70; else 2.50 if replicas==1 else 2.20; total = per_replica·replicas
- fits = total ≤ gpu_vram·util; max_concurrent = floor((usable − weights − overhead)·1e9 / (kv_bytes_per_token·S))
- Catalog: Llama-3.1-8B (8.03B, L32, kv8, d128); Qwen2.5-7B (7.615B, L28, kv4, d128); Qwen2.5-3B (3.09B, L36, kv2, d128); Qwen2.5-0.5B (0.494B, L24, kv2, d64)
- Vector: Llama-8B fp16 S=8192 C=32 util=1.0 → does NOT fit 24GB (≈52.9 GB).

## M5 KEDA (`trigger_incident.py`)
t1 = ceil(waiting/5) (waiting>0 else min); t2 = ceil(replicas·kv/0.80); desired = min(3, max(1, t1, t2)).
Vector: replicas=1, waiting=18, kv=0.94 → t1=4, t2=2, desired=3.

## M4 EPP (`mock_vllm_server/app.py`)
Score = 2.0·hit − 3.0·(Q/32) − 2.5·KV; Sheddable → 429 if all pods KV ≥ 0.85.

## M6 economics (`siamshield_simulator.py`)
kv_pool = 24·0.92 − 4.42 − 1.66 = 16.00 GB; tokens = pool·1024³/57344 ≥ 299,000; break-even = 0.85·1e6/(1450·3600·0.60) ≈ 27.1%; cost@50% ≈ $0.33/1M.
