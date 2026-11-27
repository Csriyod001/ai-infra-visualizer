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
    assert len(list_resp.json()["labs"]) == 4

    bad_resp = client.post("/api/labs/rm-rf/run")
    assert bad_resp.status_code == 404

    run_resp = client.post("/api/labs/m6-capstone/run")
    assert run_resp.status_code == 200
    body = run_resp.json()
    assert body["exit_code"] == 0
    assert "SiamShield" in body["stdout"]


def test_python_vram_parity_vectors():
    oom_resp = client.post(
        "/api/parity/vram",
        json={
            "model_id": "meta-llama/Llama-3.1-8B-Instruct",
            "weight_precision": "fp16",
            "kv_precision": "fp16",
            "seq_len": 8192,
            "concurrent_seqs": 32,
            "gpu_vram_gb": 24,
            "gpu_memory_utilization": 1.0,
        },
    )
    assert oom_resp.status_code == 200
    oom = oom_resp.json()
    assert oom["fits_gpu"] is False
    assert 52.0 <= oom["total_vram_gb"] <= 53.5

    awq_resp = client.post(
        "/api/parity/vram",
        json={
            "model_id": "Qwen/Qwen2.5-7B-Instruct",
            "weight_precision": "int4_awq",
            "kv_precision": "fp16",
            "seq_len": 4096,
            "concurrent_seqs": 32,
            "gpu_vram_gb": 24,
            "gpu_memory_utilization": 0.92,
        },
    )
    assert awq_resp.status_code == 200
    awq = awq_resp.json()
    assert awq["fits_gpu"] is True

    bad_precision = client.post(
        "/api/parity/vram",
        json={
            "model_id": "Qwen/Qwen2.5-7B-Instruct",
            "weight_precision": "int2_invalid",
            "kv_precision": "fp16",
        },
    )
    assert bad_precision.status_code == 400
