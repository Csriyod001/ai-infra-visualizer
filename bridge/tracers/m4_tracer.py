"""M4 Python Lab Tracer — executes PDPAPIIMasker, EndpointPickerScorer & GatewayResilienceRouter."""
from __future__ import annotations

import time
from typing import Any, Dict, List

from . import HANDBOOK_DIR, SPEC_GUARDRAIL_10_PY, load_handbook_module

M4_APP_FILE = "../handbook/labs/m4-gateway/mock_vllm_server/app.py"
M4_PDPA_FILE = "../handbook/labs/m4-gateway/mock_vllm_server/pdpa_guardrail.py"


async def trace_m4(scenario: str, config: Dict[str, Any]) -> Dict[str, Any]:
    extra_paths = [
        str(HANDBOOK_DIR / "labs/m4-gateway"),
        str(HANDBOOK_DIR / "labs/m4-gateway/mock_vllm_server"),
    ]
    pdpa_mod = load_handbook_module(
        "handbook_m4_pdpa",
        "labs/m4-gateway/mock_vllm_server/pdpa_guardrail.py",
        extra_sys_paths=extra_paths,
    )
    app_mod = load_handbook_module(
        "handbook_m4_app",
        "labs/m4-gateway/mock_vllm_server/app.py",
        extra_sys_paths=extra_paths,
    )

    PDPAPIIMasker = pdpa_mod.PDPAPIIMasker
    MockVLLMServer = app_mod.MockVLLMServer
    EndpointPickerScorer = app_mod.EndpointPickerScorer
    GatewayResilienceRouter = app_mod.GatewayResilienceRouter
    HTTP429RateLimitError = app_mod.HTTP429RateLimitError

    primary = MockVLLMServer(server_id="vllm-primary-svc", base_ttft_ms=5.0, base_itl_ms=1.0)
    secondary = MockVLLMServer(server_id="vllm-secondary-svc", base_ttft_ms=5.0, base_itl_ms=1.0)
    epp = EndpointPickerScorer()
    router = GatewayResilienceRouter(
        primary_backend=primary,
        secondary_backend=secondary,
        stream_timeout_s=0.15,
    )

    events: List[Dict[str, Any]] = []

    if scenario == "m4-pdpa-cache-hit":
        raw_prompt = "ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678"
        masked_text, redactions = PDPAPIIMasker.mask_text(raw_prompt)
        resp1 = await router.chat_completions(
            "sk-realtime-team",
            {"model": "qwen2.5-7b", "messages": [{"role": "user", "content": raw_prompt}], "max_tokens": 16},
        )
        resp2 = await router.chat_completions(
            "sk-realtime-team",
            {"model": "qwen2.5-7b", "messages": [{"role": "user", "content": raw_prompt}], "max_tokens": 16},
        )
        events = [
            {
                "step": 0,
                "tMs": 0,
                "plane": "security",
                "packetId": "m4-py-pdpa",
                "label": f"PDPA Mask ({redactions} redacted)",
                "fromNode": "gw",
                "toNode": "redis",
                "status": "ok",
                "pdu": {
                    "protocol": "PDPAPIIMasker.mask_text",
                    "before": {"raw_prompt": raw_prompt},
                    "after": {"masked_prompt": masked_text, "redaction_count": redactions},
                    "changedKeys": ["masked_prompt", "redaction_count"],
                },
                "graphPatch": {"nodeMetrics": {"gw": {"health": "healthy", "badgeText": f"PDPA x{redactions}"}}},
                "codeRef": {"file": M4_PDPA_FILE, "symbol": "mask_text", "lineHint": "L86-L115"},
                "narrationTh": f"รัน PDPAPIIMasker.mask_text() จริง: ปิดบัง {redactions} รายการ -> '{masked_text}' ก่อนลง Redis Cache",
            },
            {
                "step": 1,
                "tMs": 12,
                "plane": "data",
                "packetId": "m4-py-miss-store",
                "label": f"1st Call -> {resp1['routed_backend']}",
                "fromNode": "gw",
                "toNode": "p1",
                "status": "ok",
                "pdu": {
                    "protocol": "GatewayResilienceRouter",
                    "before": {"cache_hit": False},
                    "after": resp1["headers"],
                    "changedKeys": ["X-Sim-Cache-Hit", "X-Sim-PDPA-Redactions"],
                },
                "graphPatch": {"nodeMetrics": {"p1": {"health": "healthy", "badgeText": "200 OK"}}},
                "codeRef": {"file": M4_APP_FILE, "symbol": "chat_completions", "lineHint": "L370-L436"},
                "narrationTh": f"รอบแรก Cache MISS จึงส่ง sanitized prompt ไป {resp1['routed_backend']} และบันทึกผลลง Cache",
            },
            {
                "step": 2,
                "tMs": 18,
                "plane": "data",
                "packetId": "m4-py-cache-hit",
                "label": "2nd Call -> Redis HIT",
                "fromNode": "gw",
                "toNode": "redis",
                "status": "cached",
                "pdu": {
                    "protocol": "Exact Response Cache",
                    "before": {"call": 2, "key_scope": "sanitized_messages"},
                    "after": resp2["headers"],
                    "changedKeys": ["X-Sim-Cache-Hit"],
                },
                "graphPatch": {"nodeMetrics": {"redis": {"health": "healthy", "badgeText": "CACHE HIT"}}},
                "codeRef": {"file": M4_APP_FILE, "symbol": "chat_completions", "lineHint": "L392-L410"},
                "narrationTh": f"รอบที่สอง Cache HIT ทันที (X-Sim-Cache-Hit={resp2['headers']['X-Sim-Cache-Hit']}) โดยไม่ส่งข้อมูลไป GPU ซ้ำ",
            },
        ]
    elif scenario == "m4-strict-mod11":
        valid_id = "1-1007-01234-56-1"
        invalid_id = "1-1007-01234-56-9"
        v_chk = PDPAPIIMasker.validate_thai_id_checksum(valid_id)
        i_chk = PDPAPIIMasker.validate_thai_id_checksum(invalid_id)
        strict_masked, strict_cnt = PDPAPIIMasker.mask_text(f"ref {invalid_id}", strict_checksum=True)
        failsafe_masked, failsafe_cnt = PDPAPIIMasker.mask_text(f"ref {invalid_id}", strict_checksum=False)
        events = [
            {
                "step": 0,
                "tMs": 0,
                "plane": "security",
                "packetId": "m4-py-mod11",
                "label": "Modulo-11 Checksum",
                "fromNode": "gw",
                "toNode": "epp",
                "status": "ok",
                "pdu": {
                    "protocol": "PDPAPIIMasker.validate_thai_id_checksum",
                    "before": {"valid_candidate": valid_id, "typo_candidate": invalid_id},
                    "after": {
                        "valid_checksum": v_chk,
                        "typo_checksum": i_chk,
                        "strict_mode": {"text": strict_masked, "redactions": strict_cnt},
                        "failsafe_mode": {"text": failsafe_masked, "redactions": failsafe_cnt},
                    },
                    "changedKeys": ["strict_mode", "failsafe_mode"],
                },
                "graphPatch": {"nodeMetrics": {"gw": {"health": "healthy", "badgeText": "MOD-11"}}},
                "codeRef": {"file": M4_PDPA_FILE, "symbol": "validate_thai_id_checksum", "lineHint": "L71-L83"},
                "narrationTh": f"ทดสอบ Modulo-11 จริง: {valid_id} -> {v_chk}, {invalid_id} -> {i_chk} (strict={strict_cnt}, fail-safe={failsafe_cnt})",
            }
        ]
    elif scenario == "m4-batch-429":
        accepted = 0
        rejected_msg = ""
        for i in range(4):
            try:
                await router.chat_completions(
                    "sk-batch-team",
                    {"model": "qwen2.5-7b", "messages": [{"role": "user", "content": f"batch #{i}"}], "max_tokens": 8},
                )
                accepted += 1
            except HTTP429RateLimitError as exc:
                rejected_msg = str(exc)
        events = [
            {
                "step": 0,
                "tMs": 0,
                "plane": "control",
                "packetId": "m4-py-batch-429",
                "label": f"sk-batch-team -> {accepted} OK, 4th 429",
                "fromNode": "gw",
                "toNode": "redis",
                "status": "shed_429",
                "pdu": {
                    "protocol": "LiteLLM RPM Quota (3 RPM)",
                    "before": {"api_key": "sk-batch-team", "rpm_limit": 3, "sent": 4},
                    "after": {"accepted": accepted, "http_429_error": rejected_msg},
                    "changedKeys": ["accepted", "http_429_error"],
                },
                "graphPatch": {"nodeMetrics": {"gw": {"health": "degraded", "badgeText": "RPM 429"}}},
                "codeRef": {"file": M4_APP_FILE, "symbol": "chat_completions", "lineHint": "L375-L386"},
                "narrationTh": f"รันโควตา sk-batch-team (3 RPM) จริง: ผ่าน {accepted} ครั้ง และครั้งที่ 4 โดน {rejected_msg}",
            }
        ]
    elif scenario == "m4-epp-sheddable-429":
        primary.configure_chaos(kv_cache_usage_perc=0.91, num_requests_waiting=10)
        secondary.configure_chaos(kv_cache_usage_perc=0.89, num_requests_waiting=18)
        shed_err = ""
        try:
            epp.pick_best_endpoint([primary, secondary], criticality="Sheddable")
        except PermissionError as exc:
            shed_err = str(exc)
        rt_picked = epp.pick_best_endpoint([primary, secondary], criticality="Critical")
        events = [
            {
                "step": 0,
                "tMs": 0,
                "plane": "control",
                "packetId": "m4-py-epp-shed",
                "label": "Sheddable -> HTTP 429",
                "fromNode": "gw",
                "toNode": "epp",
                "status": "shed_429",
                "pdu": {
                    "protocol": "EndpointPickerScorer (GAIE v1.0.0, threshold=0.85)",
                    "before": {
                        "apiVersion": "inference.networking.x-k8s.io/v1alpha2",
                        "kind": "InferenceObjective",
                        "spec_poolRef": "vllm-pool",
                        "header": "x-gateway-inference-objective: batch-summarize",
                        "primary_kv": 0.91,
                        "secondary_kv": 0.89,
                        "criticality": "Sheddable",
                    },
                    "after": {"shed_error": shed_err, "critical_routed_to": rt_picked.server_id},
                    "changedKeys": ["shed_error", "critical_routed_to"],
                },
                "graphPatch": {
                    "nodeMetrics": {
                        "epp": {"health": "critical", "badgeText": "SHED 429"},
                        "p1": {"kvPct": 91, "health": "critical"},
                        "p2": {"kvPct": 89, "health": "critical"},
                    }
                },
                "codeRef": {"file": M4_APP_FILE, "symbol": "pick_best_endpoint", "lineHint": "L308-L333"},
                "narrationTh": f"รัน EndpointPickerScorer จริงเมื่อ KV > 85%: Sheddable โดนตัดทิ้ง ({shed_err}) แต่ Critical ยังไป {rt_picked.server_id}",
            }
        ]
    elif scenario == "m4-failover-503":
        primary.configure_chaos(inject_http_503=True)
        resp = await router.chat_completions(
            "sk-realtime-team",
            {"model": "qwen2.5-7b", "messages": [{"role": "user", "content": "failover probe"}], "max_tokens": 16},
        )
        events = [
            {
                "step": 0,
                "tMs": 0,
                "plane": "control",
                "packetId": "m4-py-p1-503",
                "label": "vllm-primary -> 503 Chaos",
                "fromNode": "epp",
                "toNode": "p1",
                "status": "error",
                "pdu": {
                    "protocol": "MockVLLMServer Chaos",
                    "before": {"inject_http_503": True},
                    "after": {"status": 503, "server": primary.server_id},
                    "changedKeys": ["status"],
                },
                "graphPatch": {"nodeMetrics": {"p1": {"health": "critical", "badgeText": "503 DOWN"}}},
                "codeRef": {"file": M4_APP_FILE, "symbol": "handle_chat_completion", "lineHint": "L124-L128"},
                "narrationTh": "ฉีด inject_http_503=True บน vllm-primary-svc จริง -> เกิด RuntimeError 503",
            },
            {
                "step": 1,
                "tMs": 10,
                "plane": "data",
                "packetId": "m4-py-failover",
                "label": f"Fallback -> {resp['routed_backend']}",
                "fromNode": "epp",
                "toNode": "p2",
                "status": "failover",
                "pdu": {
                    "protocol": "GatewayResilienceRouter Failover",
                    "before": {"primary": "vllm-primary-svc (503)"},
                    "after": resp["headers"],
                    "changedKeys": ["X-Sim-Routed-Backend", "X-Sim-Fallback-Triggered"],
                },
                "graphPatch": {"nodeMetrics": {"p2": {"health": "healthy", "badgeText": "FALLBACK OK"}}},
                "codeRef": {"file": M4_APP_FILE, "symbol": "chat_completions", "lineHint": "L413-L435"},
                "narrationTh": f"GatewayResilienceRouter สลับไป {resp['routed_backend']} อัตโนมัติ (X-Sim-Fallback-Triggered={resp['headers']['X-Sim-Fallback-Triggered']})",
            },
        ]
    elif scenario == "m4-post-call-obfuscated":
        obf_prompt = "เลขบัตร\u200b1100701234561ครับ โทร ๐๘๑-๒๓๔-๕๖๗๘"
        pre_masked, pre_cnt = PDPAPIIMasker.mask_text(obf_prompt, strict_checksum=False)
        raw_out = "ผลตรวจสอบลูกค้า 1100701234561 สถานะปกติ"
        post_masked, post_cnt = PDPAPIIMasker.mask_text(raw_out, strict_checksum=False)
        events = [
            {
                "step": 0,
                "tMs": 0,
                "plane": "security",
                "packetId": "m4-py-obf-pre",
                "label": f"Pre-Call Obfuscated Mask ({pre_cnt} redacted)",
                "fromNode": "gw",
                "toNode": "epp",
                "status": "ok",
                "pdu": {
                    "protocol": "PDPAPIIMasker.mask_text (NFKC + Thai Digits + GAIE v1.0.0)",
                    "before": {
                        "raw_prompt": obf_prompt,
                        "apiVersion": "inference.networking.x-k8s.io/v1alpha2",
                        "poolRef": "vllm-pool",
                        "header": "x-gateway-inference-objective: realtime-chat",
                    },
                    "after": {"masked_prompt": pre_masked, "redaction_count": pre_cnt},
                    "changedKeys": ["masked_prompt", "redaction_count"],
                },
                "graphPatch": {"nodeMetrics": {"gw": {"health": "healthy", "badgeText": f"PDPA x{pre_cnt}"}}},
                "codeRef": {"file": M4_PDPA_FILE, "symbol": "mask_text", "lineHint": "L86-L115"},
                "narrationTh": f"รัน PDPAPIIMasker.mask_text() จริงบนเลขบัตรติดคำไทย/เลขไทย/zero-width: ปิดบัง {pre_cnt} จุด -> '{pre_masked}'",
            },
            {
                "step": 1,
                "tMs": 10,
                "plane": "data",
                "packetId": "m4-py-obf-raw",
                "label": "Backend Raw Output",
                "fromNode": "p1",
                "toNode": "epp",
                "status": "failover",
                "pdu": {
                    "protocol": "MockVLLMServer Response",
                    "before": {"backend": primary.server_id},
                    "after": {"raw_output": raw_out},
                    "changedKeys": ["raw_output"],
                },
                "graphPatch": {"nodeMetrics": {"p1": {"health": "degraded", "badgeText": "RAW PII OUT"}}},
                "codeRef": {"file": M4_APP_FILE, "symbol": "handle_chat_completion", "lineHint": "L120-L150"},
                "narrationTh": "Backend ตอบกลับข้อความที่มีเลข 13 หลักติดมาในผลลัพธ์ -> ส่งกลับผ่าน Post-call hook",
            },
            {
                "step": 2,
                "tMs": 14,
                "plane": "security",
                "packetId": "m4-py-obf-post",
                "label": f"Post-Call Hook ({post_cnt} redacted)",
                "fromNode": "epp",
                "toNode": "gw",
                "status": "ok",
                "pdu": {
                    "protocol": "async_post_call_success_hook",
                    "before": {"raw_output": raw_out},
                    "after": {"sanitized_output": post_masked, "redaction_count": post_cnt},
                    "changedKeys": ["sanitized_output", "redaction_count"],
                },
                "graphPatch": {"nodeMetrics": {"gw": {"health": "healthy", "badgeText": "POST-CALL SAFE"}}},
                "codeRef": {"file": M4_PDPA_FILE, "symbol": "mask_messages", "lineHint": "L118-L159"},
                "narrationTh": f"Post-call PDPA hook ปิดบัง PII ในคำตอบเป็น '{post_masked}' ({post_cnt} จุด) ก่อนส่งคืนผู้ใช้",
            },
        ]
    else:
        # m4-happy-path and fallback
        primary.configure_chaos(kv_cache_usage_perc=0.32, num_requests_waiting=2)
        secondary.configure_chaos(kv_cache_usage_perc=0.25, num_requests_waiting=4)
        ratios = {"vllm-primary-svc": 0.9, "vllm-secondary-svc": 0.7}
        s1 = round(epp.score_backend(primary, ratios["vllm-primary-svc"]), 4)
        s2 = round(epp.score_backend(secondary, ratios["vllm-secondary-svc"]), 4)
        best = epp.pick_best_endpoint([primary, secondary], prefix_hit_ratios=ratios)
        resp = await router.chat_completions(
            "sk-realtime-team",
            {"model": "qwen2.5-7b", "messages": [{"role": "user", "content": "check customer 1-1007-01234-56-1"}], "max_tokens": 16},
        )
        events = [
            {
                "step": 0,
                "tMs": 0,
                "plane": "security",
                "packetId": "m4-py-pdpa",
                "label": "Pre-call PDPA",
                "fromNode": "gw",
                "toNode": "epp",
                "status": "ok",
                "pdu": {
                    "protocol": "PDPAPIIMasker",
                    "before": {"raw": "check customer 1-1007-01234-56-1"},
                    "after": {"sanitized": resp.get("sanitized_messages"), "redactions": resp["headers"]["X-Sim-PDPA-Redactions"]},
                    "changedKeys": ["sanitized", "redactions"],
                },
                "graphPatch": {"nodeMetrics": {"gw": {"health": "healthy", "badgeText": "PDPA OK"}}},
                "codeRef": {"file": M4_PDPA_FILE, "symbol": "mask_messages", "lineHint": "L118-L159"},
                "narrationTh": f"Pre-call PDPA Guardrail ปิดบัง PII จริง ({resp['headers']['X-Sim-PDPA-Redactions']} รายการ) ก่อนส่งต่อ EPP",
            },
            {
                "step": 1,
                "tMs": 8,
                "plane": "control",
                "packetId": "m4-py-epp-score",
                "label": f"EPP -> {best.server_id}",
                "fromNode": "epp",
                "toNode": "p1",
                "status": "ok",
                "pdu": {
                    "protocol": "EndpointPickerScorer",
                    "before": {"primary_score": s1, "secondary_score": s2},
                    "after": {"picked": best.server_id, "routed_backend": resp["routed_backend"]},
                    "changedKeys": ["picked"],
                },
                "graphPatch": {
                    "nodeMetrics": {
                        "epp": {"health": "healthy", "badgeText": f"S={s1}"},
                        "p1": {"kvPct": 32, "queueDepth": 2, "health": "healthy", "badgeText": "200 OK"},
                    }
                },
                "codeRef": {"file": M4_APP_FILE, "symbol": "score_backend", "lineHint": "L299-L307"},
                "narrationTh": f"EndpointPickerScorer คำนวณ Score จริง: primary={s1} vs secondary={s2} -> เลือก {best.server_id}",
            },
        ]

    return {
        "sessionId": f"py-m4-{scenario}-{int(time.time())}",
        "chapterId": "m4",
        "scenarioId": scenario,
        "scenarioTitle": f"Python Lab M4: {scenario}",
        "scenarioSubtitle": "Executed real GatewayResilienceRouter, PDPAPIIMasker & EndpointPickerScorer",
        "modeNote": SPEC_GUARDRAIL_10_PY,
        "events": events,
    }
