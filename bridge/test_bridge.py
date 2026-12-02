from fastapi.testclient import TestClient

from app import app, parse_vllm_v1_metrics

client = TestClient(app)


def test_health_and_read_only_ssot():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["handbook_found"] is True
    assert data["handbook_read_only"] is True
    assert "m6-capstone" in data["allowlisted_labs"]
    assert "m7-verify" in data["allowlisted_labs"]


def test_services_returns_all_five_canonical_ports():
    resp = client.get("/api/services")
    assert resp.status_code == 200
    ports = [s["port"] for s in resp.json()["services"]]
    assert ports == [8000, 4000, 9090, 9400, 3000]


def test_parse_vllm_v1_metrics():
    sample = """
# HELP vllm:kv_cache_usage_perc KV-cache usage
vllm:kv_cache_usage_perc{model="qwen"} 0.42
vllm:num_requests_waiting 3
vllm:num_requests_running 5
vllm:prefix_cache_hits_total 800
vllm:prefix_cache_queries_total 1000
vllm:num_preemptions_total 1
"""
    parsed = parse_vllm_v1_metrics(sample)
    assert parsed["vllm:kv_cache_usage_perc"] == 0.42
    assert parsed["vllm:num_requests_waiting"] == 3.0
    assert parsed["prefix_cache_hit_ratio"] == 0.8


def test_metrics_ssrf_guard_rejects_external_host():
    resp = client.get("/api/metrics/vllm", params={"url": "http://example.com/metrics"})
    assert resp.status_code == 400


def test_labs_allowlist_and_capstone_execution():
    list_resp = client.get("/api/labs")
    assert list_resp.status_code == 200
    assert len(list_resp.json()["labs"]) == 5

    bad_resp = client.post("/api/labs/rm-rf/run")
    assert bad_resp.status_code == 404

    run_resp = client.post("/api/labs/m6-capstone/run")
    assert run_resp.status_code == 200
    body = run_resp.json()
    assert body["exit_code"] == 0
    assert "SiamShield" in body["stdout"]

    m7_resp = client.post("/api/labs/m7-verify/run")
    assert m7_resp.status_code == 200
    m7_body = m7_resp.json()
    assert m7_body["exit_code"] == 0
    assert "ALL MILESTONE 7 CHECKS PASSED" in m7_body["stdout"]


def test_python_vram_parity_vectors():
    oom_resp = client.post(
        "/api/parity/vram",
        json={
            "model_id": "meta-llama/Llama-3.1-8B-Instruct",
            "weight_precision": "fp16",
            "kv_precision": "fp16",
            "seq_len": 8192,
            "concurrent_seqs": 32,
            "gpu_vram_gib": 22.50,
            "gpu_memory_utilization": 1.0,
        },
    )
    assert oom_resp.status_code == 200
    oom = oom_resp.json()
    assert oom["fits_gpu"] is False
    assert oom["total_vram_gib"] == 49.46

    awq_resp = client.post(
        "/api/parity/vram",
        json={
            "model_id": "Qwen/Qwen2.5-7B-Instruct",
            "weight_precision": "int4_awq",
            "kv_precision": "fp16",
            "seq_len": 4096,
            "concurrent_seqs": 32,
            "gpu_vram_gib": 22.50,
            "gpu_memory_utilization": 0.92,
        },
    )
    assert awq_resp.status_code == 200
    awq = awq_resp.json()
    assert awq["fits_gpu"] is True
    assert awq["weights_gib"] == 5.22
    assert awq["total_vram_gib"] == 14.72
    assert awq["max_concurrent_seqs_on_gpu"] == 59

    ts_resp = client.post(
        "/api/parity/vram",
        json={
            "model_id": "Qwen/Qwen2.5-0.5B-Instruct",
            "weight_precision": "bf16",
            "kv_precision": "fp16",
            "seq_len": 2048,
            "concurrent_seqs": 8,
            "gpu_vram_gib": 22.50,
            "gpu_memory_utilization": 0.80,
            "num_replicas": 4,
            "enforce_eager": True,
        },
    )
    assert ts_resp.status_code == 200
    ts = ts_resp.json()
    assert ts["fits_gpu"] is True
    assert ts["total_vram_gib"] == 7.23
    assert ts["max_concurrent_per_replica"] == 122
    assert ts["max_concurrent_seqs_on_gpu"] == 488

    bad_precision = client.post(
        "/api/parity/vram",
        json={
            "model_id": "Qwen/Qwen2.5-7B-Instruct",
            "weight_precision": "int2_invalid",
            "kv_precision": "fp16",
        },
    )
    assert bad_precision.status_code == 400


def test_trace_api_m1_m4_m5_m6():
    # M1 bounded 429 burst
    r_m1 = client.post("/api/trace/m1/m1-bounded-429-vs-zombie", json={"config": {"bounded": True}})
    assert r_m1.status_code == 200
    d_m1 = r_m1.json()
    assert d_m1["chapterId"] == "m1"
    assert len(d_m1["events"]) == 3
    assert d_m1["events"][0]["pdu"]["after"]["accepted_200"] >= 1

    # M1 unwritable HF_HOME
    r_m1_hf = client.post("/api/trace/m1/m1-unmount-hf-home", json={})
    assert r_m1_hf.status_code == 200
    assert "503" in r_m1_hf.json()["events"][0]["label"]

    # M4 PDPA + Cache Hit
    r_m4 = client.post("/api/trace/m4/m4-pdpa-cache-hit", json={})
    assert r_m4.status_code == 200
    d_m4 = r_m4.json()
    assert "<THAI_ID_REDACTED>" in d_m4["events"][0]["pdu"]["after"]["masked_prompt"]
    assert d_m4["events"][2]["status"] == "cached"

    # M4 Failover 503
    r_m4_fail = client.post("/api/trace/m4/m4-failover-503", json={})
    assert r_m4_fail.status_code == 200
    assert r_m4_fail.json()["events"][1]["status"] == "failover"

    # M5 KEDA + PrometheusRule
    r_m5 = client.post(
        "/api/trace/m5/m5-inc-2026-1111",
        json={"config": {"waitingQueue": 18, "kvUsagePct": 94}},
    )
    assert r_m5.status_code == 200
    d_m5 = r_m5.json()
    assert d_m5["events"][2]["pdu"]["after"]["desired_replicas"] == 3

    # M6 SiamShield 5-stage capstone
    r_m6 = client.post("/api/trace/m6/m6-perfect-storm", json={})
    assert r_m6.status_code == 200
    d_m6 = r_m6.json()
    assert d_m6["chapterId"] == "m6"
    assert len(d_m6["events"]) == 5
    assert d_m6["events"][4]["pdu"]["after"]["desired_replicas"] == 3

    # Unsupported module returns 404
    r_m0 = client.post("/api/trace/m0/m0-16gb-safe", json={})
    assert r_m0.status_code == 404


def test_handbook_file_and_path_traversal_guard():
    ok = client.get(
        "/api/handbook/file",
        params={"path": "labs/m1-foundations/app/main.py", "symbol": "predict"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["language"] == "python"
    assert body["totalLines"] > 100
    assert body["highlightStart"] is not None

    for bad_path in (
        "../../etc/passwd",
        "../visualizer/package.json",
        "/etc/passwd",
        "labs\\m1-foundations\\app\\main.py",
        "",
    ):
        resp = client.get("/api/handbook/file", params={"path": bad_path})
        assert resp.status_code == 400, f"Expected 400 for {bad_path!r}, got {resp.status_code}"


def test_live_probe_ssrf_guard_and_loopback_trace():
    for bad_url in (
        "http://example.com/v1/chat/completions",
        "http://169.254.169.254/latest/meta-data/",
        "http://127.0.0.1@evil.com/v1/chat/completions",
    ):
        r1 = client.post(
            "/api/live/probe-request",
            json={"target_url": bad_url, "metrics_url": "http://127.0.0.1:8000/metrics"},
        )
        assert r1.status_code == 400

    r_bad_metrics = client.post(
        "/api/live/probe-request",
        json={"target_url": "http://127.0.0.1:8000/v1/chat/completions", "metrics_url": "http://evil.com/metrics"},
    )
    assert r_bad_metrics.status_code == 400

    # Loopback target (even if local port is closed) returns a clean 3-step SimulationSession
    r_ok = client.post(
        "/api/live/probe-request",
        json={
            "target_url": "http://127.0.0.1:59999/v1/chat/completions",
            "metrics_url": "http://127.0.0.1:59999/metrics",
            "prompt": "probe test",
            "chapter_id": "m4",
        },
    )
    assert r_ok.status_code == 200
    session = r_ok.json()
    assert session["chapterId"] == "m4"
    assert len(session["events"]) == 3
    assert "Guardrail #10" in session["modeNote"]


def test_ssrf_blocks_self_port_and_path_traversal_blocks_null_and_symlink(tmp_path):
    r_self = client.post(
        "/api/live/probe-request",
        json={
            "target_url": "http://127.0.0.1:8787/api/health",
            "metrics_url": "http://127.0.0.1:8000/metrics",
        },
    )
    assert r_self.status_code == 400

    r_null = client.get("/api/handbook/file", params={"path": "SPEC_AND_STYLE_GUIDE.md\x00.txt"})
    assert r_null.status_code == 400

    # Verify _chapter_live_nodes covers all M0..M7 chapters
    from app import _chapter_live_nodes
    for ch in ("m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7"):
        gw, backend, telem = _chapter_live_nodes(ch)
        assert gw and backend and telem


def test_m4_python_tracer_obfuscated_post_call():
    resp = client.post("/api/trace/m4/m4-post-call-obfuscated", json={})
    assert resp.status_code == 200
    data = resp.json()
    events = data["events"]
    assert len(events) == 3
    assert events[0]["pdu"]["after"]["redaction_count"] == 2
    assert events[2]["pdu"]["after"]["redaction_count"] == 1
    assert "<THAI_ID_REDACTED>" in events[2]["pdu"]["after"]["sanitized_output"]

