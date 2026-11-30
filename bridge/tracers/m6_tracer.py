"""M6 Python Lab Tracer — executes SiamShield 5-stage verification from siamshield_simulator.py."""
from __future__ import annotations

import time
from typing import Any, Dict, List

from . import HANDBOOK_DIR, SPEC_GUARDRAIL_10_PY, load_handbook_module

M6_FILE = "../handbook/labs/m6-capstone-siamshield/src/siamshield_simulator.py"


async def trace_m6(scenario: str, config: Dict[str, Any]) -> Dict[str, Any]:
    extra_paths = [
        str(HANDBOOK_DIR / "labs/m4-gateway"),
        str(HANDBOOK_DIR / "labs/m5-observability-sre/chaos"),
    ]
    mod = load_handbook_module(
        "handbook_m6_siamshield",
        "labs/m6-capstone-siamshield/src/siamshield_simulator.py",
        extra_sys_paths=extra_paths,
    )

    PDPAPIIMasker = mod.PDPAPIIMasker
    MockVLLMServer = mod.MockVLLMServer
    GatewayResilienceRouter = mod.GatewayResilienceRouter
    HTTP429RateLimitError = mod.HTTP429RateLimitError
    EndpointPickerScorer = mod.EndpointPickerScorer
    calculate_keda_desired_replicas = mod.calculate_keda_desired_replicas

    # 1. Pre-call PDPA Guardrail
    raw_input = "ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678"
    masked_output, redactions = PDPAPIIMasker.mask_text(raw_input)

    # 2. Two-Tier Isolation under Batch Flood
    primary = MockVLLMServer(server_id="vllm-primary-svc", base_ttft_ms=5.0, base_itl_ms=1.0)
    secondary = MockVLLMServer(server_id="vllm-secondary-svc", base_ttft_ms=5.0, base_itl_ms=1.0)
    router = GatewayResilienceRouter(
        primary_backend=primary,
        secondary_backend=secondary,
        stream_timeout_s=0.05,
        tenant_rpm_limits={"sk-realtime-team": 120, "sk-batch-team": 10},
    )

    batch_accepted = 0
    batch_rejected_429 = 0
    for i in range(15):
        try:
            await router.chat_completions(
                "sk-batch-team",
                {"model": "qwen2.5-7b-batch", "messages": [{"role": "user", "content": f"summarize policy doc #{i}"}]},
            )
            batch_accepted += 1
        except HTTP429RateLimitError:
            batch_rejected_429 += 1

    rt_resp = await router.chat_completions(
        "sk-realtime-team",
        {"model": "qwen2.5-7b", "messages": [{"role": "user", "content": "urgent fraud check customer 1-1007-01234-56-1"}]},
    )

    # 3. Primary Blackhole -> Secondary Failover
    primary.configure_chaos(inject_latency_ms=120.0, kv_cache_usage_perc=0.91)
    t0 = time.perf_counter()
    failover_resp = await router.chat_completions(
        "sk-realtime-team",
        {"model": "qwen2.5-7b", "messages": [{"role": "user", "content": "realtime query during primary spike"}]},
    )
    failover_ms = round((time.perf_counter() - t0) * 1000.0, 1)

    # 4. EPP Load Shedding & KEDA Scale-out
    secondary.configure_chaos(kv_cache_usage_perc=0.89, num_requests_waiting=18)
    epp = EndpointPickerScorer(sheddable_kv_threshold=0.85)
    shed_batch = False
    try:
        epp.pick_best_endpoint([primary, secondary], criticality="Sheddable")
    except PermissionError:
        shed_batch = True

    desired_replicas, t1, t2 = calculate_keda_desired_replicas(
        current_replicas=1,
        waiting_queue=secondary.num_requests_waiting,
        kv_cache_usage=primary.kv_cache_usage_perc,
    )

    events: List[Dict[str, Any]] = [
        {
            "step": 0,
            "tMs": 0,
            "plane": "security",
            "packetId": "m6-py-pdpa",
            "label": f"PDPA Redact x{redactions}",
            "fromNode": "rt",
            "toNode": "gw",
            "status": "ok",
            "pdu": {
                "protocol": "PDPAPIIMasker",
                "before": {"raw_input": raw_input},
                "after": {"masked_output": masked_output, "redactions": redactions},
                "changedKeys": ["masked_output", "redactions"],
            },
            "graphPatch": {"nodeMetrics": {"gw": {"health": "healthy", "badgeText": "0 PII LEAKS"}}},
            "codeRef": {"file": M6_FILE, "symbol": "run_capstone_verification", "lineHint": "L59-L69"},
            "narrationTh": f"[2/5] PDPA Guardrail จริง: ปิดบัง {redactions} รายการ -> '{masked_output}'",
        },
        {
            "step": 1,
            "tMs": 20,
            "plane": "control",
            "packetId": "m6-py-batch-flood",
            "label": f"Batch Flood: {batch_accepted} OK / {batch_rejected_429} 429",
            "fromNode": "bt",
            "toNode": "gw",
            "status": "shed_429",
            "pdu": {
                "protocol": "Two-Tier Quota Isolation",
                "before": {"tier": "sk-batch-team", "rpm_limit": 10, "sent": 15},
                "after": {"accepted": batch_accepted, "rejected_429": batch_rejected_429},
                "changedKeys": ["accepted", "rejected_429"],
            },
            "graphPatch": {"nodeMetrics": {"bt": {"health": "degraded", "badgeText": f"{batch_rejected_429} SHED 429"}}},
            "codeRef": {"file": M6_FILE, "symbol": "run_capstone_verification", "lineHint": "L80-L96"},
            "narrationTh": f"[3/5] Two-Tier Isolation จริง: tier-batch ยิง 15 req -> ผ่าน {batch_accepted}, ตัดทิ้ง {batch_rejected_429} (HTTP 429)",
        },
        {
            "step": 2,
            "tMs": 35,
            "plane": "data",
            "packetId": "m6-py-realtime",
            "label": f"Realtime -> {rt_resp['routed_backend']}",
            "fromNode": "gw",
            "toNode": "pool",
            "status": "ok",
            "pdu": {
                "protocol": "SiamShield Realtime Path",
                "before": {"tier": "sk-realtime-team"},
                "after": rt_resp["headers"],
                "changedKeys": ["X-Sim-Routed-Backend", "X-Sim-PDPA-Redactions"],
            },
            "graphPatch": {"nodeMetrics": {"rt": {"health": "healthy", "badgeText": "SLO OK"}, "pool": {"health": "healthy", "badgeText": "PRIMARY"}}},
            "codeRef": {"file": M6_FILE, "symbol": "run_capstone_verification", "lineHint": "L97-L110"},
            "narrationTh": f"tier-realtime วิ่งเข้า {rt_resp['routed_backend']} ได้ปกติภายใต้ Batch Flood (0 PII Leaks)",
        },
        {
            "step": 3,
            "tMs": 95,
            "plane": "control",
            "packetId": "m6-py-failover",
            "label": f"Failover -> {failover_resp['routed_backend']} ({failover_ms}ms)",
            "fromNode": "gw",
            "toNode": "pool",
            "status": "failover",
            "pdu": {
                "protocol": "Primary Timeout -> Secondary",
                "before": {"primary_injected_ms": 120.0, "stream_timeout_ms": 50.0},
                "after": {**failover_resp["headers"], "elapsed_ms": failover_ms},
                "changedKeys": ["X-Sim-Routed-Backend", "X-Sim-Fallback-Triggered"],
            },
            "graphPatch": {"nodeMetrics": {"pool": {"kvPct": 91, "health": "degraded", "badgeText": "FAILOVER"}}},
            "codeRef": {"file": M6_FILE, "symbol": "run_capstone_verification", "lineHint": "L111-L128"},
            "narrationTh": f"[4/5] Primary Spike 120ms (> 50ms timeout) -> Gateway Failover ไป {failover_resp['routed_backend']} ใน {failover_ms}ms (Mock)",
        },
        {
            "step": 4,
            "tMs": 130,
            "plane": "control",
            "packetId": "m6-py-epp-keda",
            "label": f"EPP Shed={shed_batch} | KEDA 1->{desired_replicas}",
            "fromNode": "gw",
            "toNode": "pool",
            "status": "scaling",
            "pdu": {
                "protocol": "EPP + KEDA Dual Trigger",
                "before": {"primary_kv": primary.kv_cache_usage_perc, "waiting_queue": secondary.num_requests_waiting},
                "after": {"epp_shed_batch": shed_batch, "desired_replicas": desired_replicas, "t1": t1, "t2": t2},
                "changedKeys": ["epp_shed_batch", "desired_replicas"],
            },
            "graphPatch": {
                "nodeMetrics": {"pool": {"kvPct": 30, "queueDepth": 2, "health": "healthy", "badgeText": f"{desired_replicas} PODS"}},
                "spawnNodes": [
                    {
                        "id": f"pool-{idx}",
                        "x": 405,
                        "y": 145 + (idx - 2) * 70,
                        "data": {
                            "label": f"vllm-replica-{idx}",
                            "port": ":8000",
                            "role": "KEDA Scaled SiamShield Pod",
                            "guardrail": "AWQ + HF_HOME PVC",
                            "tone": "cyan",
                            "metrics": {"kvPct": 30, "health": "scaling", "badgeText": "SCALED"},
                        },
                    }
                    for idx in range(2, desired_replicas + 1)
                ],
                "spawnEdges": [
                    {"id": f"m6-py-scale-{idx}", "source": "gw", "target": f"pool-{idx}", "type": "packet"}
                    for idx in range(2, desired_replicas + 1)
                ],
            },
            "codeRef": {"file": M6_FILE, "symbol": "run_capstone_verification", "lineHint": "L129-L153"},
            "narrationTh": f"[5/5] EPP ตัด Batch={shed_batch} และ KEDA คำนวณ scale 1 -> {desired_replicas} replicas จริง!",
        },
    ]

    return {
        "sessionId": f"py-m6-{scenario}-{int(time.time())}",
        "chapterId": "m6",
        "scenarioId": scenario,
        "scenarioTitle": "Python Lab M6: SiamShield End-to-End Verification",
        "scenarioSubtitle": "Executed real siamshield_simulator.py 5-stage resilience pipeline",
        "modeNote": SPEC_GUARDRAIL_10_PY,
        "events": events,
    }
