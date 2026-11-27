import { useState } from "react";
import {
  INC_2026_1111_TIMELINE,
  calculateKedaDesiredReplicas,
  computeBurnRate,
  evaluatePrometheusAlerts,
} from "@/engine/m5Observability";

export function M5ObservabilitySim() {
  const [dcgmMode, setDcgmMode] = useState<"decode" | "prefill">("decode");
  const [waitingQueue, setWaitingQueue] = useState(18);
  const [kvUsagePct, setKvUsagePct] = useState(94);
  const [frameIdx, setFrameIdx] = useState(2);

  const keda = calculateKedaDesiredReplicas({
    currentReplicas: 1,
    waitingQueue,
    kvCacheUsage: kvUsagePct / 100,
  });

  const alerts = evaluatePrometheusAlerts({
    kvCacheUsage: kvUsagePct / 100,
    preemptionsTotal: kvUsagePct >= 90 ? 6 : 0,
    ttftP95Ms: waitingQueue > 5 ? 2950 : 420,
  });

  const burnRate = computeBurnRate(1.44, 99.9);
  const frame = INC_2026_1111_TIMELINE[frameIdx];

  return (
    <div className="space-y-4">
      {/* 1. DCGM SM_ACTIVE vs DRAM_ACTIVE */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-[var(--primary)]">1. DCGM Profiling: GPU_UTIL Trap vs SM/DRAM</span>
          <div className="flex gap-1">
            {(["decode", "prefill"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setDcgmMode(m)}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                  dcgmMode === m ? "border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)]" : "border-[var(--border)] bg-[var(--elevated)] text-[var(--muted)]"
                }`}
              >
                {m === "decode" ? "Decode (Batch=1)" : "Prefill (Chunk 2048)"}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <div className="text-[10px] text-[var(--muted)]">GPU_UTIL (หลอกตา)</div>
            <div className="font-bold text-amber-400">{dcgmMode === "decode" ? "98%" : "99%"}</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <div className="text-[10px] text-[var(--muted)]">SM_ACTIVE</div>
            <div className="font-bold text-sky-400">{dcgmMode === "decode" ? "0.18" : "0.86"}</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <div className="text-[10px] text-[var(--muted)]">DRAM_ACTIVE</div>
            <div className="font-bold text-emerald-400">{dcgmMode === "decode" ? "0.91 (BW-bound)" : "0.42"}</div>
          </div>
        </div>
      </div>

      {/* 2. KEDA Dual-Trigger */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold">2. Dual-Trigger KEDA ScaledObject (Burn Rate: {burnRate}×)</span>
          <span
            data-testid="m5-keda-replicas"
            className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-bold text-emerald-400 tabular-nums"
          >
            Desired: {keda.desired} replicas
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 text-[11px]">
          <label className="space-y-1">
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Waiting Queue (t1={keda.t1})</span>
              <span className="font-bold tabular-nums">{waitingQueue}</span>
            </div>
            <input data-testid="m5-waiting-slider" type="range" min={0} max={25} value={waitingQueue} onChange={(e) => setWaitingQueue(Number(e.target.value))} className="w-full accent-sky-400" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">KV Usage (t2={keda.t2})</span>
              <span className="font-bold tabular-nums">{kvUsagePct}%</span>
            </div>
            <input type="range" min={10} max={100} value={kvUsagePct} onChange={(e) => setKvUsagePct(Number(e.target.value))} className="w-full accent-rose-400" />
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {alerts.length === 0 ? (
            <span className="text-[11px] text-emerald-400">Alerts: NONE (Within 99.9% SLO)</span>
          ) : (
            alerts.map((a) => (
              <span key={a} className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-400">
                {a}
              </span>
            ))
          )}
        </div>
      </div>

      {/* 3. INC-2026-1111 Chaos Timeline Scrubber */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold">3. INC-2026-1111 Chaos Timeline Scrubber</span>
          <span className="font-mono text-[11px] text-[var(--primary)]">{frame.time} · {frame.label}</span>
        </div>
        <input
          data-testid="m5-timeline-slider"
          type="range"
          min={0}
          max={INC_2026_1111_TIMELINE.length - 1}
          value={frameIdx}
          onChange={(e) => setFrameIdx(Number(e.target.value))}
          className="w-full accent-sky-400"
        />
        <div className="grid grid-cols-4 gap-2 text-center text-[11px] tabular-nums">
          <div className="rounded bg-[var(--elevated)] p-1.5">Pods: <b>{frame.replicas}</b></div>
          <div className="rounded bg-[var(--elevated)] p-1.5">APC Hit: <b>{frame.apcHitPct}%</b></div>
          <div className="rounded bg-[var(--elevated)] p-1.5">KV: <b>{Math.round(frame.kvCacheUsage * 100)}%</b></div>
          <div className="rounded bg-[var(--elevated)] p-1.5">TTFT: <b>{frame.ttftP95Ms}ms</b></div>
        </div>
        <p className="text-[11px] text-[var(--muted)]">{frame.summary}</p>
      </div>
    </div>
  );
}
