# Module Visualization Matrix (M0–M7)

| Module | Simulator | Core interactions | Engine source of truth |
|---|---|---|---|
| M0 | Hybrid 85/15 & RAM budget planner | choose machine (16GB / 32GB+RTX4050 / L4 24GB), add vllm-cpu pods vs mock pods; show OOM cut-off; HF_HOME host→pod mapping | SPEC §3, chapter 00 (1.5B x2 pods ≈ 25.2 GB vs mock stack ≈ 6.36 GB) |
| M1 | Bounded queue 429, probes, cold-start | sliders λ and C_max; Little's Law; zombie work vs fail-fast 429; remove HF_HOME → /readyz 503 while /healthz 200; cold start 227.3s baked vs 9.19s shared PVC | `labs/m1-foundations/app/main.py` |
| M2 | GQA VRAM sizing, roofline, K8s lifecycle | model/precision/seq/concurrency/replicas/enforce-eager; stacked VRAM bar; startup→readiness→liveness→SIGTERM+preStop timeline; zero-spare-GPU rolling update deadlock | `labs/m2-k8s-gpu/vram_calculator.py` |
| M3 | PagedAttention, APC, RECOMPUTE, FinOps | 16-token block page table; chained block hash prefix hits; chunked prefill budget; preemption storm BF16 vs AWQ (4.76× KV pool); break-even utilization | SPEC guardrails 1–2, `mock_vllm_server/app.py` |
| M4 | Gateway, EPP, PDPA, failover | React Flow; type Thai ID/phone → Modulo-11 redaction before cache; EPP score S(i)=w_p·hit−w_q·Q/Qmax−w_kv·KV; blackhole primary → stream_timeout 3.0s failover | `mock_vllm_server/app.py`, `pdpa_guardrail.py` |
| M5 | Observability & KEDA | GPU_UTIL vs SM_ACTIVE/DRAM_ACTIVE; KEDA dual trigger desired replicas; INC-2026-1111 timeline scrubber; 14.4× burn rate | `labs/m5-observability-sre/chaos/trigger_incident.py` |
| M6 | SiamShield mission control | tier-realtime vs tier-batch; "perfect storm" button; SLO gauges (TTFT<800ms, ITL<30ms, 0 PII leaks); 5-DoD rubric; 34 interview cards | `labs/m6-capstone-siamshield/src/siamshield_simulator.py` |
| M7 | Kueue, DRA v1 CEL & Slurm training | gpu-shared-cohort 6-GPU borrow (33%→100%) & Priority 1000 reclaim + PID-1 SIGTERM os.replace() exit 143; Young-Daly T_opt=120m (92.31%) & Ring-AllReduce; DRA resource.k8s.io/v1 CEL compareTo(20Gi)>=0; Slurm srun 2-node Xid 79 drain & --requeue | `chapters/07-cluster-training-kueue-dra-slurm.md`, `labs/m7-cluster-training/` |
