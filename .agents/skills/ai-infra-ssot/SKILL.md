---
name: ai-infra-ssot
description: >-
  Use whenever writing simulator logic, copy, or numbers about vLLM, Kubernetes GPU, gateway, observability, the SiamShield capstone, or M7 cluster scheduling & training (Kueue, DRA, Slurm). Ensures consistency with the read-only handbook SSOT and its 12 engineering guardrails.
---

# AI Infra SSOT

Source: `../handbook/SPEC_AND_STYLE_GUIDE.md` (read it; never edit it). Key guardrails:

1. vLLM V1 enables Automatic Prefix Caching and chunked prefill by default; baselines use `--no-enable-prefix-caching`. Use Pure Binary `GiB` (`1024^3` bytes); NVIDIA L4 is `22.50 GiB` ECC-usable (`24.00 GiB` raw). KV pool grows **`4.41×`** (`3.135 GiB / 58,700 tok` BF16 → `13.82 GiB / 258,773 tok` AWQ real untied `5.22 GiB`, or FP8 `~8.11 GiB` + `28 KiB/tok` FP8 KV) from **quantization + higher `--gpu-memory-utilization`**, NOT from lowering `--max-model-len`.
2. Use V1 metric names (`vllm:kv_cache_usage_perc`, `vllm:prefix_cache_hits_total`, `..._queries_total`, `vllm:num_preemptions_total`, ...). V1 uses RECOMPUTE, not SWAP. Also monitor DCGM hardware faults (`DCGM_FI_DEV_XID_ERRORS`, `DCGM_FI_DEV_ECC_DBE_VOL_TOTAL`, `DCGM_FI_DEV_CLOCK_THROTTLE_REASONS`) and KEDA `scaleDown.stabilizationWindowSeconds: 300` (`3→1` damping vs `cooldownPeriod: 120` for `1→0`).
3. 16GB machines: at most 1 vllm-cpu pod (Qwen2.5-0.5B); use mock server (<80MB) for multi-replica.
4. fake-gpu-operator ≠ NVIDIA time-slicing ConfigMap; time-slicing needs `--enforce-eager` (4× `0.5B` Eager @ `u=0.80` saves `6.00 GiB`: `8.80 → 2.80 GiB`, `Max C=122/rep, 488 total`).
10. Never claim mock-pod numbers (boot 8–10s, failover ~60ms) as production GPU SLA (real: 35–75s boot from PVC, transient failover TTFT `~3.1–3.6s` vs post-failover steady-state `640.0 ms`, `T_step(2048) ≈ 260–380 ms` vs `T_step(256) ≈ 32–48 ms`).
11. Pin model revision SHA. 12. Quantization needs a Thai/JSON eval gate.
Canonical names & 2026 APIs: cluster `ai-platform-local`, ns `ai-platform`, `HF_HOME=/cache/huggingface`, PVC `hf-model-cache-pvc`, ports 8000/4000/6379/5432/9090/3000/9400; GAIE `v1.0.0` (`InferencePool` `inference.networking.k8s.io/v1` + `InferenceObjective` `inference.networking.x-k8s.io/v1alpha2`, singular `spec.poolRef`, header `x-gateway-inference-objective`, double-proxy `ai-inference-gateway:8080/v1`).
M6 & M7 extensions: 34 Interview Defense Cards; M7 Kueue `gpu-shared-cohort` 6-GPU borrow (`33% → 100%`) & Priority 1000 reclaim (`PID-1 SIGTERM → os.replace() → exit 143`), Young-Daly `T_opt = 120m` (`92.31%` goodput), DRA `resource.k8s.io/v1` CEL `compareTo(quantity('20Gi')) >= 0`, Slurm 2-node Xid 79 drain & `--requeue`, and Bridge `m7-verify` (`VERIFY_MODE=static bash labs/m7-cluster-training/verify_m7.sh`).

Formulas and test vectors: [canonical-formulas.md](./references/canonical-formulas.md).
