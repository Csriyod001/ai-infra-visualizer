"""
Non-invasive read-only Python lab tracers for AI Infra Interactive Visualizer.
Dynamically imports real lab modules from ../handbook/labs/ without modifying
any SSOT files.
"""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from typing import Any, Dict, List

HANDBOOK_DIR = (Path(__file__).resolve().parent / "../../../handbook").resolve()

SUPPORTED_TRACE_MODULES = ("m1", "m4", "m5", "m6")

SPEC_GUARDRAIL_10_PY = (
    "SPEC Guardrail #10: ตัวเลขจาก Python Lab จริง (Read-Only Local/Mock Execution) "
    "ไม่ใช่ SLA ของ Production Cloud GPU (L4 PVC boot ~35-75s, failover ~3.0-3.5s)"
)


def load_handbook_module(
    mod_name: str,
    rel_path: str,
    extra_sys_paths: List[str] | None = None,
) -> Any:
    """Load a Python module from HANDBOOK_DIR via importlib.util (read-only)."""
    target = (HANDBOOK_DIR / rel_path).resolve()
    if not target.is_relative_to(HANDBOOK_DIR) or not target.is_file():
        raise FileNotFoundError(f"Handbook module not found: {rel_path}")

    if mod_name in sys.modules:
        return sys.modules[mod_name]

    if extra_sys_paths:
        for p in extra_sys_paths:
            if p not in sys.path:
                sys.path.insert(0, p)

    spec = importlib.util.spec_from_file_location(mod_name, str(target))
    if spec is None or spec.loader is None:
        raise ImportError(f"Failed to load module spec for {rel_path}")

    module = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = module
    spec.loader.exec_module(module)
    return module


async def run_python_trace(
    module: str,
    scenario: str,
    config: Dict[str, Any] | None = None,
) -> Dict[str, Any]:
    """Dispatch trace execution to the corresponding module tracer."""
    cfg = config or {}
    mod = module.lower()
    if mod == "m1":
        from .m1_tracer import trace_m1

        return await trace_m1(scenario, cfg)
    if mod == "m4":
        from .m4_tracer import trace_m4

        return await trace_m4(scenario, cfg)
    if mod == "m5":
        from .m5_tracer import trace_m5

        return await trace_m5(scenario, cfg)
    if mod == "m6":
        from .m6_tracer import trace_m6

        return await trace_m6(scenario, cfg)
    raise ValueError(f"Unsupported trace module: {module}")
