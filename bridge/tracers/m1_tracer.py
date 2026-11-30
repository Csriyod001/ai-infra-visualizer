"""M1 Python Lab Tracer — executes BoundedInferenceEngine from labs/m1-foundations/app/main.py."""
from __future__ import annotations

import asyncio
import tempfile
import time
from typing import Any, Dict, List

from . import SPEC_GUARDRAIL_10_PY, load_handbook_module

M1_FILE = "../handbook/labs/m1-foundations/app/main.py"


async def trace_m1(scenario: str, config: Dict[str, Any]) -> Dict[str, Any]:
    mod = load_handbook_module("handbook_m1_main", "labs/m1-foundations/app/main.py")
    ServiceConfig = mod.ServiceConfig
    BoundedInferenceEngine = mod.BoundedInferenceEngine

    hf_writable = config.get("hfHomeWritable", scenario != "m1-unmount-hf-home")
    bounded = bool(config.get("bounded", True))

    with tempfile.TemporaryDirectory(prefix="ai_infra_m1_hf_") as tmpdir:
        hf_home = tmpdir if hf_writable else "/proc/nonexistent-readonly-hf-home"
        if scenario == "m1-normal-predict":
            svc_cfg = ServiceConfig(
                hf_home=hf_home,
                enable_bounded_queue=bounded,
                max_concurrent_requests=4,
                queue_acquire_timeout_sec=0.08,
                simulated_inference_sec=0.01,
            )
            engine = BoundedInferenceEngine(svc_cfg)
            live_code, live_body = await engine.liveness_check()
            ready_code, ready_body = await engine.readiness_check()
            pred_code, pred_body, _ = await engine.predict(
                {"transaction_id": "tx-py-001", "amount_thb": 185000.0}
            )
            metrics_text = engine.render_prometheus_metrics()

            events: List[Dict[str, Any]] = [
                {
                    "step": 0,
                    "tMs": 0,
                    "plane": "control",
                    "packetId": "m1-py-readyz",
                    "label": f"GET /readyz -> {ready_code}",
                    "fromNode": "app",
                    "toNode": "pvc",
                    "status": "ok" if ready_code == 200 else "error",
                    "pdu": {
                        "protocol": "HTTP/1.1 Kubelet Probe",
                        "before": {"hf_home": hf_home, "probe": "/readyz"},
                        "after": ready_body,
                        "changedKeys": ["status", "hf_home_writable"],
                    },
                    "graphPatch": {
                        "nodeMetrics": {
                            "app": {"health": "healthy" if ready_code == 200 else "degraded", "badgeText": f"/readyz {ready_code}"},
                            "pvc": {"health": "healthy" if hf_writable else "critical", "badgeText": "RW OK" if hf_writable else "EROFS"},
                        }
                    },
                    "codeRef": {"file": M1_FILE, "symbol": "readiness_check", "lineHint": "L110-L128"},
                    "narrationTh": f"รันโค้ดจริง readiness_check(): /healthz={live_code}, /readyz={ready_code} (hf_home_writable={ready_body.get('hf_home_writable')})",
                },
                {
                    "step": 1,
                    "tMs": 12,
                    "plane": "data",
                    "packetId": "m1-py-predict",
                    "label": f"POST /v1/predict -> {pred_code}",
                    "fromNode": "client",
                    "toNode": "sem",
                    "status": "ok" if pred_code == 200 else "shed_429",
                    "pdu": {
                        "protocol": "FastAPI + asyncio.Semaphore",
                        "before": {"transaction_id": "tx-py-001", "amount_thb": 185000.0},
                        "after": pred_body,
                        "changedKeys": ["risk_score", "decision", "latency_ms"],
                    },
                    "graphPatch": {
                        "nodeMetrics": {
                            "sem": {"health": "healthy", "queueDepth": 0, "badgeText": "SEM OK"},
                            "app": {"health": "healthy", "latencyMs": pred_body.get("latency_ms", 10), "badgeText": f"{pred_body.get('decision', 'OK')}"},
                        }
                    },
                    "codeRef": {"file": M1_FILE, "symbol": "predict", "lineHint": "L130-L186"},
                    "narrationTh": f"รัน predict() จริงได้ HTTP {pred_code}: risk_score={pred_body.get('risk_score')}, decision={pred_body.get('decision')} ({pred_body.get('latency_ms')}ms)",
                },
                {
                    "step": 2,
                    "tMs": 24,
                    "plane": "telemetry",
                    "packetId": "m1-py-metrics",
                    "label": "GET /metrics",
                    "fromNode": "app",
                    "toNode": "client",
                    "status": "ok",
                    "pdu": {
                        "protocol": "Prometheus Exposition",
                        "before": {"liveness": live_body.get("status")},
                        "after": metrics_text.strip(),
                        "changedKeys": ["ai_service_completed_requests_total"],
                    },
                    "codeRef": {"file": M1_FILE, "symbol": "render_prometheus_metrics", "lineHint": "L187-L206"},
                    "narrationTh": f"render_prometheus_metrics() คืน completed={engine.completed_requests_total}, shed={engine.shed_requests_total}",
                },
            ]
            return {
                "sessionId": f"py-m1-{scenario}-{int(time.time())}",
                "chapterId": "m1",
                "scenarioId": scenario,
                "scenarioTitle": "Python Lab: BoundedInferenceEngine Normal Predict",
                "scenarioSubtitle": "Executed real BoundedInferenceEngine from labs/m1-foundations/app/main.py",
                "modeNote": SPEC_GUARDRAIL_10_PY,
                "events": events,
            }

        if scenario == "m1-unmount-hf-home":
            svc_cfg = ServiceConfig(hf_home=hf_home, enable_bounded_queue=bounded)
            engine = BoundedInferenceEngine(svc_cfg)
            live_code, live_body = await engine.liveness_check()
            ready_code, ready_body = await engine.readiness_check()

            events = [
                {
                    "step": 0,
                    "tMs": 0,
                    "plane": "control",
                    "packetId": "m1-py-hf-probe",
                    "label": f"verify_hf_home -> {ready_code}",
                    "fromNode": "app",
                    "toNode": "pvc",
                    "status": "error" if ready_code != 200 else "ok",
                    "pdu": {
                        "protocol": "readOnlyRootFilesystem Check",
                        "before": {"hf_home": hf_home},
                        "after": ready_body,
                        "changedKeys": ["hf_home_writable", "reason"],
                    },
                    "graphPatch": {
                        "nodeMetrics": {
                            "pvc": {"health": "critical" if not ready_body.get("hf_home_writable") else "healthy", "badgeText": "UNWRITABLE" if ready_code != 200 else "WRITABLE"},
                            "app": {"health": "degraded" if ready_code != 200 else "healthy", "badgeText": f"/readyz {ready_code}"},
                        }
                    },
                    "codeRef": {"file": M1_FILE, "symbol": "verify_hf_home_writable", "lineHint": "L81-L100"},
                    "narrationTh": f"รัน verify_hf_home_writable() จริง: /readyz คืน HTTP {ready_code} ({ready_body.get('reason')})",
                },
                {
                    "step": 1,
                    "tMs": 15,
                    "plane": "control",
                    "packetId": "m1-py-healthz",
                    "label": f"GET /healthz -> {live_code}",
                    "fromNode": "client",
                    "toNode": "app",
                    "status": "ok",
                    "pdu": {
                        "protocol": "Liveness vs Readiness Separation",
                        "before": {"probe": "/healthz"},
                        "after": live_body,
                        "changedKeys": ["status"],
                    },
                    "graphPatch": {
                        "nodeMetrics": {
                            "app": {"health": "degraded" if ready_code != 200 else "healthy", "badgeText": f"/healthz {live_code}"},
                        }
                    },
                    "codeRef": {"file": M1_FILE, "symbol": "liveness_check", "lineHint": "L102-L108"},
                    "narrationTh": f"/healthz ยังคืน HTTP {live_code} ({live_body.get('status')}) เพื่อไม่ให้ Kubelet สั่ง Restart Loop ขณะ PVC มีปัญหา",
                },
            ]
            return {
                "sessionId": f"py-m1-{scenario}-{int(time.time())}",
                "chapterId": "m1",
                "scenarioId": scenario,
                "scenarioTitle": "Python Lab: /healthz 200 vs /readyz 503 Probe Separation",
                "scenarioSubtitle": "Executed real BoundedInferenceEngine probe checks with unwritable HF_HOME",
                "modeNote": SPEC_GUARDRAIL_10_PY,
                "events": events,
            }

        # Default: m1-bounded-429-vs-zombie (concurrent burst)
        svc_cfg = ServiceConfig(
            hf_home=hf_home,
            enable_bounded_queue=bounded,
            max_concurrent_requests=4,
            queue_acquire_timeout_sec=0.03,
            simulated_inference_sec=0.05,
        )
        engine = BoundedInferenceEngine(svc_cfg)
        burst_count = 12
        results = await asyncio.gather(
            *[
                engine.predict({"transaction_id": f"tx-burst-{i}", "amount_thb": 120000 + i * 1000})
                for i in range(burst_count)
            ]
        )
        ok_count = sum(1 for code, _, _ in results if code == 200)
        shed_count = sum(1 for code, _, _ in results if code == 429)
        sample_429 = next((body for code, body, _ in results if code == 429), None)
        live_code, _ = await engine.liveness_check()
        ready_code, _ = await engine.readiness_check()
        metrics_text = engine.render_prometheus_metrics()

        events = [
            {
                "step": 0,
                "tMs": 0,
                "plane": "data",
                "packetId": "m1-py-burst",
                "label": f"Burst {burst_count} reqs -> {ok_count} OK / {shed_count} 429",
                "fromNode": "client",
                "toNode": "sem",
                "status": "shed_429" if shed_count > 0 else "ok",
                "pdu": {
                    "protocol": "asyncio.Semaphore(4) + 30ms timeout",
                    "before": {"concurrent_requests": burst_count, "enable_bounded_queue": bounded, "max_concurrent_requests": 4},
                    "after": {"accepted_200": ok_count, "shed_429": shed_count, "sample_429": sample_429},
                    "changedKeys": ["accepted_200", "shed_429"],
                },
                "graphPatch": {
                    "nodeMetrics": {
                        "client": {"health": "degraded", "badgeText": f"{burst_count} CONC"},
                        "sem": {
                            "health": "critical" if shed_count > 0 else "healthy",
                            "queueDepth": shed_count,
                            "badgeText": f"{shed_count} SHED 429" if shed_count > 0 else "UNBOUNDED",
                        },
                    }
                },
                "codeRef": {"file": M1_FILE, "symbol": "predict", "lineHint": "L130-L158"},
                "narrationTh": f"ยิง Burst จริง {burst_count} requests เข้า BoundedInferenceEngine: ผ่าน {ok_count} (200 OK), ตัดทิ้งทันที {shed_count} (429 Too Many Requests)",
            },
            {
                "step": 1,
                "tMs": 55,
                "plane": "control",
                "packetId": "m1-py-probes",
                "label": f"/healthz {live_code} | /readyz {ready_code}",
                "fromNode": "sem",
                "toNode": "app",
                "status": "ok",
                "pdu": {
                    "protocol": "FastAPI Worker + Probes",
                    "before": {"in_flight_after_burst": engine.in_flight_requests},
                    "after": {"healthz": live_code, "readyz": ready_code, "completed": engine.completed_requests_total},
                    "changedKeys": ["completed", "healthz", "readyz"],
                },
                "graphPatch": {
                    "nodeMetrics": {
                        "app": {"health": "healthy", "badgeText": f"{ok_count} DONE"},
                        "pvc": {"health": "healthy" if hf_writable else "critical", "badgeText": "HF_HOME OK" if hf_writable else "EROFS"},
                    }
                },
                "codeRef": {"file": M1_FILE, "symbol": "readiness_check", "lineHint": "L110-L128"},
                "narrationTh": f"หลังจบ Burst Event loop ยังนิ่ง: /healthz={live_code}, /readyz={ready_code}, completed_requests_total={engine.completed_requests_total}",
            },
            {
                "step": 2,
                "tMs": 85,
                "plane": "telemetry",
                "packetId": "m1-py-prom",
                "label": "Prometheus /metrics",
                "fromNode": "app",
                "toNode": "client",
                "status": "ok",
                "pdu": {
                    "protocol": "Prometheus Exposition",
                    "before": {"total_requests": engine.total_requests},
                    "after": metrics_text.strip(),
                    "changedKeys": ["ai_service_shed_requests_total"],
                },
                "codeRef": {"file": M1_FILE, "symbol": "render_prometheus_metrics", "lineHint": "L187-L206"},
                "narrationTh": f"Metrics จริงจาก BoundedInferenceEngine: total={engine.total_requests}, shed={engine.shed_requests_total}, latency_sum={engine.latency_sum_seconds:.4f}s",
            },
        ]
        return {
            "sessionId": f"py-m1-{scenario}-{int(time.time())}",
            "chapterId": "m1",
            "scenarioId": scenario,
            "scenarioTitle": "Python Lab: Bounded Semaphore 429 Shedding",
            "scenarioSubtitle": f"Executed {burst_count} real concurrent coroutines via BoundedInferenceEngine",
            "modeNote": SPEC_GUARDRAIL_10_PY,
            "events": events,
        }
