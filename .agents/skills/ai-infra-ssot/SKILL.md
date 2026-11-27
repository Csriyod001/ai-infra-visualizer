---
name: ai-infra-ssot
description: >-
  Use whenever writing simulator logic, copy, or numbers about vLLM, Kubernetes GPU, gateway, observability or the SiamShield capstone. Ensures consistency with the read-only handbook SSOT and its 12 engineering guardrails.
---

# AI Infra SSOT

Source: `../handbook/SPEC_AND_STYLE_GUIDE.md` (read it; never edit it). Key guardrails:

1. vLLM V1 enables Automatic Prefix Caching and chunked prefill by default; baselines use `--no-enable-prefix-caching`. KV pool grows >3× from **quantization + higher `--gpu-memory-utilization`**, NOT from lowering `--max-model-len`.
2. Use V1 metric names (`vllm:kv_cache_usage_perc`, `vllm:prefix_cache_hits_total`, `..._queries_total`, `vllm:num_preemptions_total`, ...). V1 uses RECOMPUTE, not SWAP.
3. 16GB machines: at most 1 vllm-cpu pod (Qwen2.5-0.5B); use mock server (<80MB) for multi-replica.
4. fake-gpu-operator ≠ NVIDIA time-slicing ConfigMap; time-slicing needs `--enforce-eager`.
10. Never claim mock-pod numbers (boot 8–10s, failover ~60ms) as production GPU SLA (real: 35–75s boot from PVC, 3.0–3.5s failover).
11. Pin model revision SHA. 12. Quantization needs a Thai/JSON eval gate.
Canonical names: cluster `ai-platform-local`, ns `ai-platform`, `HF_HOME=/cache/huggingface`, PVC `hf-model-cache-pvc`, ports 8000/4000/6379/5432/9090/3000/9400.

Formulas and test vectors: [canonical-formulas.md](./references/canonical-formulas.md).
