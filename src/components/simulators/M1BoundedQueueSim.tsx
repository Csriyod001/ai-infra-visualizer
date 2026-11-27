import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { COLD_START_COMPARISON, computeProbes, computeQueueMetrics } from "@/engine/m1Queue";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  state: "in" | "ok" | "shed";
}

export function M1BoundedQueueSim() {
  const [arrivalRate, setArrivalRate] = useState(50);
  const [maxConcurrent, setMaxConcurrent] = useState(8);
  const [bounded, setBounded] = useState(true);
  const [hfWritable, setHfWritable] = useState(true);
  const [running, setRunning] = useState(true);

  const metrics = computeQueueMetrics({ arrivalRate, maxConcurrent, serviceSec: 0.5, bounded });
  const probes = computeProbes({
    hfHomeWritable: hfWritable,
    inFlight: arrivalRate > metrics.capacityRps ? maxConcurrent : Math.min(maxConcurrent, Math.round(arrivalRate * 0.4)),
    maxConcurrent,
    eventLoopAlive: true,
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const particles: Particle[] = [];
    let raf = 0;
    let tick = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Gate barrier
      ctx.strokeStyle = bounded ? "#10b981" : "#f43f5e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.48, 12);
      ctx.lineTo(w * 0.48, h - 12);
      ctx.stroke();

      if (running && !reduced) {
        tick++;
        const spawnEvery = Math.max(2, Math.round(24 - arrivalRate / 3));
        if (tick % spawnEvery === 0 && particles.length < 70) {
          const isOverflow = Math.random() * arrivalRate > metrics.capacityRps;
          particles.push({
            x: 10,
            y: 20 + Math.random() * (h - 40),
            vx: 2.2,
            vy: 0,
            state: isOverflow && bounded ? "shed" : "in",
          });
        }
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          if (p.state === "shed" && p.x >= w * 0.46) {
            p.vx = -2.0;
            p.vy = 1.6;
          } else if (p.state === "in" && p.x >= w * 0.5) {
            p.state = "ok";
          }
          if (p.x < 0 || p.x > w + 10 || p.y > h + 10) particles.splice(i, 1);
        }
      }

      for (const p of particles) {
        ctx.fillStyle = p.state === "ok" ? "#10b981" : p.state === "shed" ? "#f59e0b" : "#38bdf8";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      if (running && !reduced) raf = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [arrivalRate, bounded, metrics.capacityRps, running]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
              Bounded Semaphore Queue (HTTP 429) &amp; Little&apos;s Law
            </h3>
            <p className="text-[11px] text-[var(--muted)]">
              Capacity μ = C_max / 0.5s = {metrics.capacityRps} req/s · Shed 429: {metrics.shedRps} req/s
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="m1-bounded-toggle"
              onClick={() => setBounded((b) => !b)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                bounded
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                  : "border-rose-500/40 bg-rose-500/15 text-rose-400"
              }`}
            >
              {bounded ? "Bounded (HTTP 429)" : "Unbounded (Zombie OOM)"}
            </button>
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-1.5 text-[var(--fg)]"
              aria-label={running ? "Pause simulation" : "Play simulation"}
            >
              {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setArrivalRate(50);
                setMaxConcurrent(8);
                setBounded(true);
                setHfWritable(true);
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-1.5 text-[var(--fg)]"
              aria-label="Reset simulation"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={520}
          height={110}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)]"
        />

        <div className="grid grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Arrival Rate (λ)</span>
              <span className="font-bold tabular-nums">{arrivalRate} req/s</span>
            </div>
            <input type="range" min={4} max={60} value={arrivalRate} onChange={(e) => setArrivalRate(Number(e.target.value))} className="w-full accent-sky-400" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Semaphore (C_max)</span>
              <span className="font-bold tabular-nums">{maxConcurrent} slots</span>
            </div>
            <input type="range" min={2} max={24} value={maxConcurrent} onChange={(e) => setMaxConcurrent(Number(e.target.value))} className="w-full accent-emerald-400" />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <div className="text-[10px] text-[var(--muted)]">Accepted</div>
            <div className="font-bold text-emerald-400">{metrics.acceptedRps} req/s</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <div className="text-[10px] text-[var(--muted)]">{bounded ? "HTTP 429 Shed" : "Zombie Backlog"}</div>
            <div className={`font-bold ${bounded ? "text-amber-400" : "text-rose-400"}`}>
              {bounded ? `${metrics.shedRps} req/s` : `+${metrics.backlogPerSec}/s`}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <div className="text-[10px] text-[var(--muted)]">Est. Latency</div>
            <div className="font-bold text-[var(--fg)]">{metrics.expectedLatencyMs} ms</div>
          </div>
        </div>
      </div>

      {/* Probes + Cold-Start */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold">/healthz vs /readyz Probes</span>
            <button
              type="button"
              data-testid="m1-hf-toggle"
              onClick={() => setHfWritable((v) => !v)}
              className="rounded-md border border-[var(--border)] bg-[var(--elevated)] px-2 py-0.5 text-[11px]"
            >
              {hfWritable ? "Unmount HF_HOME" : "Mount HF_HOME"}
            </button>
          </div>
          <div className="flex gap-2 tabular-nums">
            <span className="rounded-md bg-emerald-500/15 px-2 py-1 font-bold text-emerald-400">/healthz: {probes.healthz}</span>
            <span
              data-testid="m1-readyz-badge"
              className={`rounded-md px-2 py-1 font-bold ${
                probes.readyz === 200 ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400"
              }`}
            >
              /readyz: {probes.readyz}
            </span>
          </div>
          <p className="text-[11px] text-[var(--muted)]">{probes.reason}</p>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 space-y-2 text-xs tabular-nums">
          <div className="font-bold">Cold-Start: Baked vs Shared PVC ({COLD_START_COMPARISON.speedup}×)</div>
          <div className="space-y-1.5 text-[11px]">
            <div>Baked 14GB Image: <b className="text-rose-400">{COLD_START_COMPARISON.bakedSec}s</b></div>
            <div className="h-2 w-full rounded bg-rose-500/70" />
            <div>Shared HF_HOME PVC: <b className="text-emerald-400">{COLD_START_COMPARISON.sharedPvcSec}s</b></div>
            <div className="h-2 w-[6%] rounded bg-emerald-400" />
          </div>
        </div>
      </div>
    </div>
  );
}
