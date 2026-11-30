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
from pathlib import Path, PurePosixPath
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from tracers import SUPPORTED_TRACE_MODULES, run_python_trace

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
    """SSRF Guard: only allow scraping/probing loopback (127.0.0.1 / localhost) HTTP endpoints."""
    parsed = urlparse(url)
    if (
        parsed.scheme not in ("http", "https")
        or parsed.hostname not in ("127.0.0.1", "localhost")
        or parsed.username is not None
        or parsed.password is not None
    ):
        raise HTTPException(
            status_code=400,
            detail="Only loopback URLs (http://127.0.0.1:* or http://localhost:*) without credentials are permitted.",
        )
    return url


def resolve_handbook_file(rel_path: str) -> Path:
    """Strict Path Traversal Guard: only allow read-only files inside HANDBOOK_DIR."""
    if not rel_path or "\x00" in rel_path or "\\" in rel_path or rel_path.startswith("/"):
        raise HTTPException(status_code=400, detail="Invalid handbook file path")

    posix_parts = PurePosixPath(rel_path).parts
    if not posix_parts or any(part in ("..", "") for part in posix_parts):
        raise HTTPException(status_code=400, detail="Path traversal is not permitted")

    resolved = (HANDBOOK_DIR / rel_path).resolve()
    if not resolved.is_relative_to(HANDBOOK_DIR):
        raise HTTPException(status_code=400, detail="Path escapes handbook root")
    if not resolved.is_file():
        raise HTTPException(status_code=404, detail=f"Handbook file not found: {rel_path}")
    if resolved.stat().st_size > 262_144:
        raise HTTPException(status_code=413, detail="Handbook file exceeds 256 KB read limit")
    return resolved


_LINE_HINT_RE = re.compile(r"^L?(\d+)(?:-L?(\d+))?$")


def _find_highlight_range(
    lines: List[str],
    symbol: Optional[str],
    line_hint: Optional[str],
) -> Tuple[Optional[int], Optional[int]]:
    total = len(lines)
    if total == 0:
        return None, None
    if line_hint:
        m = _LINE_HINT_RE.match(line_hint.strip())
        if m:
            start = max(1, min(total, int(m.group(1))))
            end = max(start, min(total, int(m.group(2) or start)))
            return start, end
    if symbol:
        sym = symbol.strip()
        patterns = (f"def {sym}", f"async def {sym}", f"class {sym}", sym)
        for pat in patterns:
            for idx, line in enumerate(lines, start=1):
                if pat in line:
                    return idx, min(total, idx + 14)
    return None, None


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


class TraceRunRequest(BaseModel):
    config: Dict[str, Any] = Field(default_factory=dict)


class LiveProbeRequest(BaseModel):
    target_url: str = "http://127.0.0.1:8000/v1/chat/completions"
    metrics_url: str = "http://127.0.0.1:8000/metrics"
    model: str = "qwen2.5-7b"
    prompt: str = "ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678"
    api_key: str = "sk-realtime-team"
    max_tokens: int = Field(default=32, ge=1, le=512)
    chapter_id: str = "m4"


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
        "trace_modules": list(SUPPORTED_TRACE_MODULES),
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


@app.post("/api/trace/{module}/{scenario}")
async def run_trace_endpoint(
    module: str,
    scenario: str,
    req: TraceRunRequest | None = None,
) -> Dict[str, Any]:
    mod = module.lower()
    if mod not in SUPPORTED_TRACE_MODULES:
        raise HTTPException(
            status_code=404,
            detail=f"No Python lab tracer for module '{module}'. Supported: {SUPPORTED_TRACE_MODULES}",
        )
    cfg = req.config if req is not None else {}
    return await run_python_trace(mod, scenario, cfg)


@app.get("/api/handbook/file")
def get_handbook_file(
    path: str = Query(..., description="Relative path inside HANDBOOK_DIR"),
    symbol: Optional[str] = Query(default=None),
    line_hint: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    resolved = resolve_handbook_file(path)
    raw_lines = resolved.read_text(encoding="utf-8", errors="replace").splitlines()
    start, end = _find_highlight_range(raw_lines, symbol, line_hint)
    suffix = resolved.suffix.lower().lstrip(".")
    lang_map = {"py": "python", "ts": "typescript", "yaml": "yaml", "yml": "yaml", "sh": "bash", "md": "markdown"}
    return {
        "path": path,
        "language": lang_map.get(suffix, suffix or "text"),
        "totalLines": len(raw_lines),
        "highlightStart": start,
        "highlightEnd": end,
        "lines": [{"num": idx + 1, "text": text} for idx, text in enumerate(raw_lines)],
    }


def _chapter_live_nodes(chapter_id: str) -> Tuple[str, str, str]:
    mapping = {
        "m1": ("client", "app", "sem"),
        "m4": ("gw", "p1", "epp"),
        "m5": ("prom", "vllm", "graf"),
        "m6": ("gw", "pool", "rt"),
    }
    return mapping.get(chapter_id, ("gw", "p1", "epp"))


@app.post("/api/live/probe-request")
async def live_probe_request(req: LiveProbeRequest) -> Dict[str, Any]:
    safe_target = validate_local_metrics_url(req.target_url)
    safe_metrics = validate_local_metrics_url(req.metrics_url)
    gw_node, backend_node, telemetry_node = _chapter_live_nodes(req.chapter_id)

    before_metrics: Dict[str, Any] = {"reachable": False}
    after_metrics: Dict[str, Any] = {"reachable": False}
    probe_status_code = 0
    probe_error: Optional[str] = None
    probe_response_preview: Any = None
    probe_headers: Dict[str, str] = {}
    t_start = time.perf_counter()

    async with httpx.AsyncClient(timeout=2.5, follow_redirects=False) as client:
        try:
            m_before = await client.get(safe_metrics)
            m_before.raise_for_status()
            before_metrics = {"reachable": True, **parse_vllm_v1_metrics(m_before.text)}
        except Exception as exc:
            before_metrics = {"reachable": False, "error": str(exc)}

        t_start = time.perf_counter()
        try:
            resp = await client.post(
                safe_target,
                json={
                    "model": req.model,
                    "messages": [{"role": "user", "content": req.prompt}],
                    "max_tokens": req.max_tokens,
                },
                headers={"Authorization": f"Bearer {req.api_key}"},
            )
            probe_status_code = resp.status_code
            probe_headers = {
                k: v
                for k, v in resp.headers.items()
                if k.lower().startswith("x-") or k.lower() in ("content-type", "retry-after")
            }
            try:
                probe_response_preview = resp.json()
            except Exception:
                probe_response_preview = resp.text[:400]
        except Exception as exc:
            probe_error = str(exc)
        elapsed_ms = round((time.perf_counter() - t_start) * 1000.0, 1)

        try:
            m_after = await client.get(safe_metrics)
            m_after.raise_for_status()
            after_metrics = {"reachable": True, **parse_vllm_v1_metrics(m_after.text)}
        except Exception as exc:
            after_metrics = {"reachable": False, "error": str(exc)}

    probe_ok = probe_error is None and 200 <= probe_status_code < 400
    probe_status = "ok" if probe_ok else ("shed_429" if probe_status_code == 429 else "error")

    changed_metrics: List[str] = []
    if before_metrics.get("reachable") and after_metrics.get("reachable"):
        for k in (
            "vllm:kv_cache_usage_perc",
            "vllm:num_requests_running",
            "vllm:num_requests_waiting",
            "vllm:prefix_cache_hits_total",
            "vllm:prefix_cache_queries_total",
        ):
            if before_metrics.get(k) != after_metrics.get(k):
                changed_metrics.append(k)

    kv_pct = (
        round(float(after_metrics["vllm:kv_cache_usage_perc"]) * 100.0, 1)
        if after_metrics.get("reachable") and "vllm:kv_cache_usage_perc" in after_metrics
        else None
    )
    q_depth = (
        int(after_metrics["vllm:num_requests_waiting"])
        if after_metrics.get("reachable") and "vllm:num_requests_waiting" in after_metrics
        else None
    )

    events = [
        {
            "step": 0,
            "tMs": 0,
            "plane": "telemetry",
            "packetId": "live-metrics-before",
            "label": "Scrape /metrics (Before)",
            "fromNode": backend_node,
            "toNode": telemetry_node,
            "status": "ok" if before_metrics.get("reachable") else "error",
            "pdu": {
                "protocol": "Prometheus Scrape (Before)",
                "before": {"metrics_url": safe_metrics},
                "after": before_metrics,
                "changedKeys": ["reachable"],
            },
            "codeRef": {
                "file": "../handbook/labs/m4-gateway/mock_vllm_server/app.py",
                "symbol": "render_prometheus_metrics",
                "lineHint": "L206-L272",
            },
            "narrationTh": (
                f"Scrape {safe_metrics} ก่อนยิงคำขอสำเร็จ"
                if before_metrics.get("reachable")
                else f"ยังเชื่อมต่อ {safe_metrics} ไม่ได้ ({before_metrics.get('error', 'unreachable')})"
            ),
        },
        {
            "step": 1,
            "tMs": round(elapsed_ms),
            "plane": "data",
            "packetId": "live-http-probe",
            "label": f"POST -> HTTP {probe_status_code or 'ERR'} ({elapsed_ms}ms)",
            "fromNode": gw_node,
            "toNode": backend_node,
            "status": probe_status,
            "pdu": {
                "protocol": "Live Loopback HTTP Probe",
                "before": {"target_url": safe_target, "model": req.model, "prompt": req.prompt},
                "after": {
                    "status_code": probe_status_code,
                    "latency_ms": elapsed_ms,
                    "headers": probe_headers,
                    "body": probe_response_preview if probe_error is None else {"error": probe_error},
                },
                "changedKeys": ["status_code", "latency_ms"],
            },
            "graphPatch": {
                "nodeMetrics": {
                    backend_node: {
                        "health": "healthy" if probe_ok else "critical",
                        "latencyMs": elapsed_ms,
                        "badgeText": f"HTTP {probe_status_code}" if probe_status_code else "UNREACHABLE",
                    }
                }
            },
            "codeRef": {
                "file": "../handbook/labs/m4-gateway/mock_vllm_server/app.py",
                "symbol": "chat_completions",
                "lineHint": "L370-L436",
            },
            "narrationTh": (
                f"ยิงคำขอจริงเข้า {safe_target} ได้ HTTP {probe_status_code} ใน {elapsed_ms}ms"
                if probe_error is None
                else f"ยิงคำขอเข้า {safe_target} ไม่สำเร็จ: {probe_error} (เปิด local mock/cluster port ก่อนทดสอบ)"
            ),
        },
        {
            "step": 2,
            "tMs": round(elapsed_ms) + 10,
            "plane": "telemetry",
            "packetId": "live-metrics-after",
            "label": "Scrape /metrics (After)",
            "fromNode": backend_node,
            "toNode": telemetry_node,
            "status": "ok" if after_metrics.get("reachable") else "error",
            "pdu": {
                "protocol": "Prometheus Scrape Diff (After)",
                "before": before_metrics,
                "after": after_metrics,
                "changedKeys": changed_metrics or ["reachable"],
            },
            "graphPatch": {
                "nodeMetrics": {
                    backend_node: {
                        **({"kvPct": kv_pct} if kv_pct is not None else {}),
                        **({"queueDepth": q_depth} if q_depth is not None else {}),
                        "health": "healthy" if probe_ok else "degraded",
                    }
                }
            },
            "codeRef": {
                "file": "../handbook/labs/m5-observability-sre/chaos/trigger_incident.py",
                "symbol": "run_live_chaos",
                "lineHint": "L215-L222",
            },
            "narrationTh": (
                f"Scrape /metrics หลังยิงคำขอ: เปลี่ยนแปลง {', '.join(changed_metrics) if changed_metrics else 'ไม่มี delta'}"
                if after_metrics.get("reachable")
                else f"หลังยิงคำขอ ยังไม่สามารถ scrape {safe_metrics} ได้"
            ),
        },
    ]

    return {
        "sessionId": f"live-tap-{req.chapter_id}-{int(time.time())}",
        "chapterId": req.chapter_id,
        "scenarioId": "live-cluster-tap",
        "scenarioTitle": f"Live Cluster Tap ({safe_target})",
        "scenarioSubtitle": f"Real HTTP probe + before/after /metrics scrape ({elapsed_ms}ms)",
        "modeNote": "SPEC Guardrail #10: Live Cluster Tap จาก local :4000/:8000 (Mock/Local) ไม่ใช่ SLA ของ Production Cloud GPU",
        "events": events,
    }
