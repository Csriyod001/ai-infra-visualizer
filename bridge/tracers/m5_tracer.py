"""M5 Python Lab Tracer — executes KEDA & Prometheus alert math from trigger_incident.py."""
from __future__ import annotations

import time
from typing import Any, Dict, List

from . import SPEC_GUARDRAIL_10_PY, load_handbook_module

M5_FILE = "../handbook/labs/m5-observability-sre/chaos/trigger_incident.py"


async def trace_m5(scenario: str, config: Dict[str, Any]) -> Dict[str, Any]:
    mod = load_handbook_module(
        "handbook_m5_chaos",
        "labs/m5-observability-sre/chaos/trigger_incident.py",
    )
    ClusterTelemetrySnapshot = mod.ClusterTelemetrySnapshot
    calculate_keda_desired_replicas = mod.calculate_keda_desired_replicas
    evaluate_prometheus_alerts = mod.evaluate_prometheus_alerts

    waiting_q = int(config.get("waitingQueue", 18))
    kv_pct = float(config.get("kvUsagePct", 94))
    kv_frac = max(0.0, min(1.0, kv_pct / 100.0))

    baseline = ClusterTelemetrySnapshot(
        replicas=1,
        num_requests_waiting=1,
        kv_cache_usage_perc=0.22,
        ttft_p95_ms=380.0,
        preemptions_total=0,
    )
    surge = ClusterTelemetrySnapshot(
        replicas=1,
        num_requests_waiting=waiting_q,
        kv_cache_usage_perc=kv_frac,
        ttft_p95_ms=2950.0 if kv_frac > 0.85 or waiting_q > 10 else 520.0,
        preemptions_total=6 if kv_frac >= 0.90 else 0,
    )

    baseline_alerts = evaluate_prometheus_alerts(baseline)
    surge_alerts = evaluate_prometheus_alerts(surge)
    desired, t1, t2 = calculate_keda_desired_replicas(
        current_replicas=surge.replicas,
        waiting_queue=surge.num_requests_waiting,
        kv_cache_usage=surge.kv_cache_usage_perc,
    )

    post_scale = ClusterTelemetrySnapshot(
        replicas=desired,
        num_requests_waiting=max(0, round(waiting_q / max(1, desired) / 3)),
        kv_cache_usage_perc=round(kv_frac / max(1, desired), 3),
        ttft_p95_ms=490.0,
        preemptions_total=0,
    )
    post_alerts = evaluate_prometheus_alerts(post_scale)

    events: List[Dict[str, Any]] = [
        {
            "step": 0,
            "tMs": 0,
            "plane": "telemetry",
            "packetId": "m5-py-baseline",
            "label": "Baseline Scrape (1 pod)",
            "fromNode": "vllm",
            "toNode": "prom",
            "status": "ok",
            "pdu": {
                "protocol": "ClusterTelemetrySnapshot",
                "before": {"replicas": baseline.replicas},
                "after": {
                    "num_requests_waiting": baseline.num_requests_waiting,
                    "kv_cache_usage_perc": baseline.kv_cache_usage_perc,
                    "ttft_p95_ms": baseline.ttft_p95_ms,
                    "alerts": baseline_alerts,
                },
                "changedKeys": ["alerts"],
            },
            "graphPatch": {
                "nodeMetrics": {
                    "vllm": {"kvPct": 22, "queueDepth": 1, "health": "healthy", "badgeText": "1 POD"},
                    "prom": {"health": "healthy", "badgeText": "0 ALERTS"},
                }
            },
            "codeRef": {"file": M5_FILE, "symbol": "evaluate_prometheus_alerts", "lineHint": "L56-L65"},
            "narrationTh": f"T+00s Baseline จาก trigger_incident.py: KV=22%, Queue=1, TTFT=380ms, Alerts={baseline_alerts}",
        },
        {
            "step": 1,
            "tMs": 15000,
            "plane": "telemetry",
            "packetId": "m5-py-surge",
            "label": f"Surge: {len(surge_alerts)} Alerts Fired",
            "fromNode": "prom",
            "toNode": "graf",
            "status": "error" if surge_alerts else "ok",
            "pdu": {
                "protocol": "PrometheusRule Evaluation",
                "before": {"waiting_queue": baseline.num_requests_waiting, "kv_cache_usage_perc": baseline.kv_cache_usage_perc},
                "after": {
                    "waiting_queue": surge.num_requests_waiting,
                    "kv_cache_usage_perc": surge.kv_cache_usage_perc,
                    "ttft_p95_ms": surge.ttft_p95_ms,
                    "fired_alerts": surge_alerts,
                },
                "changedKeys": ["waiting_queue", "kv_cache_usage_perc", "fired_alerts"],
            },
            "graphPatch": {
                "nodeMetrics": {
                    "vllm": {"kvPct": round(kv_frac * 100), "queueDepth": waiting_q, "health": "critical" if surge_alerts else "healthy", "badgeText": "SURGE"},
                    "prom": {"health": "critical" if surge_alerts else "healthy", "badgeText": f"{len(surge_alerts)} ALERTS"},
                    "graf": {"health": "degraded" if surge_alerts else "healthy", "badgeText": "RB-AI-005"},
                }
            },
            "codeRef": {"file": M5_FILE, "symbol": "evaluate_prometheus_alerts", "lineHint": "L56-L65"},
            "narrationTh": f"T+15s evaluate_prometheus_alerts() จริง: Queue={waiting_q}, KV={kv_frac*100:.0f}% -> ยิง {len(surge_alerts)} Alerts: {', '.join(surge_alerts) or 'NONE'}",
        },
        {
            "step": 2,
            "tMs": 20000,
            "plane": "control",
            "packetId": "m5-py-keda",
            "label": f"KEDA Scale 1 -> {desired}",
            "fromNode": "prom",
            "toNode": "keda",
            "status": "scaling" if desired > 1 else "ok",
            "pdu": {
                "protocol": "calculate_keda_desired_replicas",
                "before": {"current_replicas": 1, "waiting_queue": waiting_q, "kv_cache_usage": kv_frac},
                "after": {"desired_replicas": desired, "trigger1_queue": t1, "trigger2_kv": t2},
                "changedKeys": ["desired_replicas", "trigger1_queue", "trigger2_kv"],
            },
            "graphPatch": {
                "nodeMetrics": {
                    "keda": {"health": "scaling" if desired > 1 else "healthy", "badgeText": f"1 -> {desired} PODS"},
                },
                **(
                    {
                        "spawnNodes": [
                            {
                                "id": "hf-model-cache-pvc",
                                "x": 200,
                                "y": 175,
                                "data": {
                                    "label": "hf-model-cache-pvc",
                                    "role": "Shared ReadOnlyMany/RWX Model Cache",
                                    "guardrail": "Warm PVC mount avoids re-download",
                                    "tone": "amber",
                                    "metrics": {"health": "healthy", "badgeText": "PVC MOUNT"},
                                },
                            },
                            *[
                                {
                                    "id": f"vllm-primary-{idx}",
                                    "x": 400,
                                    "y": 165 + (idx - 2) * 75,
                                    "data": {
                                        "label": f"vllm-primary-{idx}",
                                        "port": ":8000",
                                        "role": "KEDA Scaled Replica",
                                        "guardrail": "preStop 60s drain",
                                        "tone": "cyan",
                                        "metrics": {"kvPct": round(post_scale.kv_cache_usage_perc * 100), "health": "scaling", "badgeText": "SCALED"},
                                    },
                                }
                                for idx in range(2, desired + 1)
                            ],
                        ],
                        "spawnEdges": [
                            {"id": f"m5-py-e-{idx}", "source": "keda", "target": f"vllm-primary-{idx}", "dashed": True}
                            for idx in range(2, desired + 1)
                        ],
                    }
                    if desired > 1
                    else {}
                ),
            },
            "codeRef": {"file": M5_FILE, "symbol": "calculate_keda_desired_replicas", "lineHint": "L35-L54"},
            "narrationTh": f"calculate_keda_desired_replicas() จริง: T1(Queue)={t1}, T2(KV)={t2} -> desired={desired} replicas",
        },
        {
            "step": 3,
            "tMs": 40000,
            "plane": "telemetry",
            "packetId": "m5-py-recover",
            "label": f"Recovered ({desired} pods)",
            "fromNode": "keda",
            "toNode": "vllm",
            "status": "ok",
            "pdu": {
                "protocol": "Post-Scale SLO Check",
                "before": {"ttft_p95_ms": surge.ttft_p95_ms, "alerts": surge_alerts},
                "after": {
                    "replicas": post_scale.replicas,
                    "kv_cache_usage_perc": post_scale.kv_cache_usage_perc,
                    "ttft_p95_ms": post_scale.ttft_p95_ms,
                    "alerts": post_alerts,
                },
                "changedKeys": ["replicas", "ttft_p95_ms", "alerts"],
            },
            "graphPatch": {
                "nodeMetrics": {
                    "vllm": {"kvPct": round(post_scale.kv_cache_usage_perc * 100), "queueDepth": post_scale.num_requests_waiting, "health": "healthy", "badgeText": "RECOVERED"},
                    "prom": {"health": "healthy", "badgeText": "0 ALERTS"},
                }
            },
            "codeRef": {"file": M5_FILE, "symbol": "run_simulation", "lineHint": "L124-L145"},
            "narrationTh": f"T+40s Post-Scale: Replicas={post_scale.replicas}, KV={post_scale.kv_cache_usage_perc*100:.1f}%, TTFT={post_scale.ttft_p95_ms:.0f}ms, Alerts={post_alerts}",
        },
    ]

    return {
        "sessionId": f"py-m5-{scenario}-{int(time.time())}",
        "chapterId": "m5",
        "scenarioId": scenario,
        "scenarioTitle": f"Python Lab M5: KEDA Dual-Trigger ({desired} Replicas)",
        "scenarioSubtitle": "Executed real trigger_incident.py KEDA & PrometheusRule evaluator",
        "modeNote": SPEC_GUARDRAIL_10_PY,
        "events": events,
    }
