"""
Optional Local FastAPI Live Bridge for AI Infra Interactive Visualizer.
Strictly read-only against ../handbook/ SSOT; binds to 127.0.0.1 only.
"""
from __future__ import annotations

import asyncio
import importlib.util
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List
from urllib.parse import urlparse

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

HANDBOOK_DIR = (Path(__file__).resolve().parent / "../../handbook").resolve()

ALLOWED_ORIGINS = [
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "http://127.0.0.1:4173",
    "http://localhost:4173",
]

CANONICAL_SERVICES = [
    {"id": "vllm", "name": "vLLM / Mock vLLM", "host": "127.0.0.1", "port": 8000},
    {"id": "litellm", "name": "LiteLLM Proxy", "host": "127.0.0.1", "port": 4000},
    {"id": "prometheus", "name": "Prometheus", "host": "127.0.0.1", "port": 9090},
    {"id": "dcgm", "name": "DCGM Exporter", "host": "127.0.0.1", "port": 9400},
    {"id": "grafana", "name": "Grafana", "host": "127.0.0.1", "port": 3000},
]

ALLOWED_LABS: Dict[str, Dict[str, Any]] = {
    "m0-env": {
        "module": "M0",
        "title": "Environment & Hybrid Guardrail Check",
        "command_preview": "bash scripts/check-env.sh",
        "argv": ["bash", str(HANDBOOK_DIR / "scripts/check-env.sh")],
    },
    "m2-vram": {
        "module": "M2",
        "title": "GQA VRAM Calculator (Python SSOT)",
        "command_preview": "python3 labs/m2-k8s-gpu/vram_calculator.py",
        "argv": [sys.executable, str(HANDBOOK_DIR / "labs/m2-k8s-gpu/vram_calculator.py")],
    },
    "m5-chaos": {
        "module": "M5",
        "title": "KEDA Dual-Trigger & INC-2026-1111 Sim",
        "command_preview": "python3 labs/m5-observability-sre/chaos/trigger_incident.py --simulate",
        "argv": [
            sys.executable,
            str(HANDBOOK_DIR / "labs/m5-observability-sre/chaos/trigger_incident.py"),
            "--simulate",
        ],
    },
    "m6-capstone": {
        "module": "M6",
        "title": "SiamShield AI End-to-End Capstone Sim",
        "command_preview": "python3 labs/m6-capstone-siamshield/src/siamshield_simulator.py",
        "argv": [
            sys.executable,
            str(HANDBOOK_DIR / "labs/m6-capstone-siamshield/src/siamshield_simulator.py"),
        ],
    },
}

_METRIC_LINE_RE = re.compile(
    r"^(vllm:[a-zA-Z0-9_]+)(?:\{[^}]*\})?\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)"
)


def parse_vllm_v1_metrics(raw: str) -> Dict[str, float]:
    """Parse canonical vLLM V1 Prometheus exposition text."""
    wanted = {
        "vllm:kv_cache_usage_perc": 0.0,
        "vllm:num_requests_running": 0.0,
        "vllm:num_requests_waiting": 0.0,
        "vllm:prefix_cache_hits_total": 0.0,
        "vllm:prefix_cache_queries_total": 0.0,
        "vllm:num_preemptions_total": 0.0,
    }
    for line in raw.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        m = _METRIC_LINE_RE.match(line)
        if m and m.group(1) in wanted:
            wanted[m.group(1)] += float(m.group(2))

    queries = wanted["vllm:prefix_cache_queries_total"]
    hits = wanted["vllm:prefix_cache_hits_total"]
    hit_ratio = round(hits / max(queries, 1e-9), 4) if queries > 0 else 0.0
    return {**wanted, "prefix_cache_hit_ratio": hit_ratio}


def validate_local_metrics_url(url: str) -> str:
    """SSRF Guard: only allow scraping loopback (127.0.0.1 / localhost) HTTP endpoints."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or parsed.hostname not in ("127.0.0.1", "localhost"):
        raise HTTPException(
            status_code=400,
            detail="Only loopback URLs (http://127.0.0.1:* or http://localhost:*) are permitted.",
        )
    return url


def _load_vram_module():
    path = HANDBOOK_DIR / "labs/m2-k8s-gpu/vram_calculator.py"
    if not path.is_file():
        raise HTTPException(status_code=404, detail="vram_calculator.py not found in handbook SSOT")
    mod_name = "handbook_vram_calculator"
    if mod_name in sys.modules:
        return sys.modules[mod_name]
    spec = importlib.util.spec_from_file_location(mod_name, str(path))
    if spec is None or spec.loader is None:
        raise HTTPException(status_code=500, detail="Failed to load vram_calculator.py spec")
    module = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = module
    spec.loader.exec_module(module)
    return module


class VramParityRequest(BaseModel):
    model_id: str = "meta-llama/Llama-3.1-8B-Instruct"
    weight_precision: str = "fp16"
    kv_precision: str = "fp16"
    seq_len: int = Field(default=8192, ge=128, le=131072)
    concurrent_seqs: int = Field(default=32, ge=1, le=512)
    gpu_vram_gb: float = Field(default=24.0, gt=0)
    gpu_memory_utilization: float = Field(default=1.0, gt=0, le=1.0)
    num_replicas: int = Field(default=1, ge=1, le=8)
    enforce_eager: bool = False


app = FastAPI(title="AI Infra Visualizer Live Bridge", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/api/health")
def get_health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "python_version": sys.version.split()[0],
        "handbook_found": HANDBOOK_DIR.is_dir(),
        "handbook_read_only": True,
        "allowlisted_labs": list(ALLOWED_LABS.keys()),
    }


async def _probe_port(svc: Dict[str, Any]) -> Dict[str, Any]:
    try:
        _, writer = await asyncio.wait_for(
            asyncio.open_connection(svc["host"], svc["port"]),
            timeout=0.35,
        )
        writer.close()
        await writer.wait_closed()
        return {**svc, "reachable": True}
    except Exception:
        return {**svc, "reachable": False}


@app.get("/api/services")
async def get_services() -> Dict[str, Any]:
    results = await asyncio.gather(*[_probe_port(s) for s in CANONICAL_SERVICES])
    return {"services": results}


@app.get("/api/metrics/vllm")
async def get_vllm_metrics(
    url: str = Query(default="http://127.0.0.1:8000/metrics"),
) -> Dict[str, Any]:
    safe_url = validate_local_metrics_url(url)
    disclaimer = "SPEC Guardrail #10: Mock pod numbers are NOT production GPU SLA."
    try:
        async with httpx.AsyncClient(timeout=2.0, follow_redirects=False) as client:
            resp = await client.get(safe_url)
            resp.raise_for_status()
            parsed = parse_vllm_v1_metrics(resp.text)
            return {
                "reachable": True,
                "url": safe_url,
                "source": "live-local-endpoint",
                "disclaimer": disclaimer,
                "metrics": parsed,
                "error": None,
            }
    except Exception as exc:
        return {
            "reachable": False,
            "url": safe_url,
            "source": "live-local-endpoint",
            "disclaimer": disclaimer,
            "metrics": None,
            "error": str(exc),
        }


@app.get("/api/labs")
def list_labs() -> Dict[str, List[Dict[str, str]]]:
    labs = [
        {
            "id": k,
            "module": v["module"],
            "title": v["title"],
            "command_preview": v["command_preview"],
        }
        for k, v in ALLOWED_LABS.items()
    ]
    return {"labs": labs}


@app.post("/api/labs/{lab_id}/run")
def run_lab(lab_id: str) -> Dict[str, Any]:
    entry = ALLOWED_LABS.get(lab_id)
    if entry is None:
        raise HTTPException(status_code=404, detail=f"Lab '{lab_id}' is not in allowlist")
    if not HANDBOOK_DIR.is_dir():
        raise HTTPException(status_code=404, detail="Handbook SSOT directory not found")

    t0 = time.perf_counter()
    try:
        proc = subprocess.run(
            entry["argv"],
            cwd=str(HANDBOOK_DIR),
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        duration_ms = round((time.perf_counter() - t0) * 1000, 1)
        return {
            "lab_id": lab_id,
            "exit_code": proc.returncode,
            "duration_ms": duration_ms,
            "stdout": proc.stdout[-12000:],
            "stderr": proc.stderr[-4000:],
        }
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail=f"Lab '{lab_id}' timed out after 15s")


@app.post("/api/parity/vram")
def parity_vram(req: VramParityRequest) -> Dict[str, Any]:
    mod = _load_vram_module()
    spec = mod.MODEL_CATALOG.get(req.model_id)
    if spec is None:
        raise HTTPException(status_code=400, detail=f"Unknown model_id: {req.model_id}")

    try:
        res = mod.calculate_vram_sizing(
            spec=spec,
            weight_precision=req.weight_precision,
            kv_precision=req.kv_precision,
            seq_len=req.seq_len,
            concurrent_seqs=req.concurrent_seqs,
            gpu_vram_gb=req.gpu_vram_gb,
            gpu_memory_utilization=req.gpu_memory_utilization,
            num_replicas=req.num_replicas,
            enforce_eager=req.enforce_eager,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "model_id": res.model_id,
        "weights_gb": res.weights_gb,
        "kv_cache_bytes_per_token": res.kv_cache_bytes_per_token,
        "kv_cache_gb": res.kv_cache_gb,
        "overhead_gb": res.overhead_gb,
        "total_vram_gb": res.total_vram_gb,
        "total_vram_gib": res.total_vram_gib,
        "fits_gpu": res.fits_gpu,
        "max_concurrent_seqs_on_gpu": res.max_concurrent_seqs_on_gpu,
        "source": "handbook/labs/m2-k8s-gpu/vram_calculator.py",
    }
