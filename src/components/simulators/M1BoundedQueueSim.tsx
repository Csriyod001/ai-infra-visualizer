import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetricCell, MetricStrip } from "@/components/ui/metric-strip";
import { Slider } from "@/components/ui/slider";
import { COLD_START_COMPARISON, computeProbes, computeQueueMetrics } from "@/engine/m1Queue";
import { useHandbookStore } from "@/store/useHandbookStore";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  state: "in" | "ok" | "shed";
}

function readCanvasTone(varName: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return val || fallback;
}

export function M1BoundedQueueSim({ isActive = true }: { isActive?: boolean }) {
  const simPreset = useHandbookStore((s) => s.simPreset);
  const [arrivalRate, setArrivalRate] = useState(50);
  const [maxConcurrent, setMaxConcurrent] = useState(8);
  const [bounded, setBounded] = useState(true);
  const [hfWritable, setHfWritable] = useState(true);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== "undefined"
      ? (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false)
      : false,
  );

  useEffect(() => {
    if (!simPreset || simPreset.chapterId !== "m1") return;
    if (simPreset.presetId === "hf-unmount") {
      setHfWritable(false);
    } else if (simPreset.presetId === "bounded-429") {
      setArrivalRate(50);
      setMaxConcurrent(8);
      setBounded(true);
      setHfWritable(true);
    }
  }, [simPreset]);

  const metrics = computeQueueMetrics({ arrivalRate, maxConcurrent, serviceSec: 0.5, bounded });
  const probes = computeProbes({
    hfHomeWritable: hfWritable,
    inFlight:
      arrivalRate > metrics.capacityRps
        ? maxConcurrent
        : Math.min(maxConcurrent, Math.round(arrivalRate * 0.4)),
    maxConcurrent,
    eventLoopAlive: true,
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const tickRef = useRef(0);

  const stepAndRender = useCallback(
    (advance: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const particles = particlesRef.current;
      ctx.clearRect(0, 0, w, h);

      const emerald = readCanvasTone("--tone-emerald", "oklch(0.76 0.14 162)");
      const rose = readCanvasTone("--tone-rose", "oklch(0.72 0.17 16)");
      const amber = readCanvasTone("--tone-amber", "oklch(0.80 0.15 78)");
      const cyan = readCanvasTone("--tone-cyan", "oklch(0.76 0.14 222)");

      // Gate barrier
      ctx.strokeStyle = bounded ? emerald : rose;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.48, 12);
      ctx.lineTo(w * 0.48, h - 12);
      ctx.stroke();

      if (advance) {
        tickRef.current += 1;
        const spawnEvery = Math.max(2, Math.round(24 - arrivalRate / 3));
        if ((tickRef.current - 1) % spawnEvery === 0 && particles.length < 70) {
          const isOverflow = Math.random() * arrivalRate > metrics.capacityRps;
          particles.push({
            x: 10,
            y: 20 + Math.random() * (h - 40),
            vx: 2.2 * speed,
            vy: 0,
            state: isOverflow && bounded ? "shed" : "in",
          });
        }
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          if (p.state === "shed" && p.x >= w * 0.46) {
            p.vx = -2.0 * speed;
            p.vy = 1.6 * speed;
          } else if (p.state === "in" && p.x >= w * 0.5) {
            p.state = "ok";
          }
          if (p.x < 0 || p.x > w + 10 || p.y > h + 10) particles.splice(i, 1);
        }
      }

      for (const p of particles) {
        ctx.fillStyle = p.state === "ok" ? emerald : p.state === "shed" ? amber : cyan;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    [arrivalRate, bounded, metrics.capacityRps, speed],
  );

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const onChange = (ev: MediaQueryListEvent) => setPrefersReducedMotion(ev.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    let raf = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    const FIXED_STEP_MS = 1000 / 60;

    if (!running || !isActive || prefersReducedMotion) {
      stepAndRender(false);
      return;
    }

    const loop = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - lastTime));
      lastTime = now;
      accumulator += dt;

      let stepped = false;
      while (accumulator >= FIXED_STEP_MS) {
        stepAndRender(true);
        accumulator -= FIXED_STEP_MS;
        stepped = true;
      }
      if (!stepped) {
        stepAndRender(false);
      }
      raf = requestAnimationFrame(loop);
    };

    stepAndRender(false);
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [isActive, prefersReducedMotion, running, stepAndRender]);

  return (
    <div className="space-y-4">
      {/* Header + Simulation Controls */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--tone-cyan)]">
            Bounded Semaphore Queue (HTTP 429) &amp; Little&apos;s Law
          </h3>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
            Capacity μ = C_max / 0.5s = {metrics.capacityRps} req/s · Shed 429: {metrics.shedRps} req/s
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={bounded ? "outline" : "destructive"}
            data-testid="m1-bounded-toggle"
            onClick={() => setBounded((b) => !b)}
            className="min-h-10 text-xs font-semibold sm:min-h-8 sm:h-8"
          >
            {bounded ? "Bounded (HTTP 429)" : "Unbounded (Zombie OOM)"}
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            onClick={() => setRunning((r) => !r)}
            aria-label={running ? "Pause simulation" : "Play simulation"}
            className="size-10 sm:size-8"
          >
            {running ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            onClick={() => {
              setRunning(false);
              stepAndRender(true);
            }}
            aria-label="Step simulation"
            className="size-10 sm:size-8"
          >
            <StepForward className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 0.5 : 1))}
            aria-label="Cycle simulation speed"
            className="min-h-10 px-2.5 font-mono text-xs tabular-nums sm:min-h-8 sm:h-8"
          >
            {speed}×
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            onClick={() => {
              setArrivalRate(50);
              setMaxConcurrent(8);
              setBounded(true);
              setHfWritable(true);
              setSpeed(1);
              particlesRef.current = [];
              tickRef.current = 0;
              stepAndRender(false);
            }}
            aria-label="Reset simulation"
            className="size-10 sm:size-8"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Particle Canvas */}
      <canvas
        ref={canvasRef}
        width={520}
        height={110}
        role="img"
        aria-label={`Queue simulation canvas: arrival ${arrivalRate} req/s, capacity ${metrics.capacityRps} req/s, ${bounded ? "bounded HTTP 429 shedding" : "unbounded backlog"}`}
        className="w-full rounded-[var(--radius-container)] border border-border bg-[var(--code-bg)]"
      />

      {/* Sliders */}
      <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Arrival Rate (λ)</span>
            <span className="font-mono font-bold tabular-nums text-foreground">{arrivalRate} req/s</span>
          </div>
          <Slider
            aria-label="Arrival Rate lambda"
            min={4}
            max={60}
            step={1}
            value={[arrivalRate]}
            onValueChange={([v]) => setArrivalRate(v)}
          />
          <div className="flex justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
            <span>4 req/s</span>
            <span>60 req/s</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Semaphore (C_max)</span>
            <span className="font-mono font-bold tabular-nums text-foreground">{maxConcurrent} slots</span>
          </div>
          <Slider
            aria-label="Semaphore max concurrency"
            min={2}
            max={24}
            step={1}
            value={[maxConcurrent]}
            onValueChange={([v]) => setMaxConcurrent(v)}
          />
          <div className="flex justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
            <span>2 slots</span>
            <span>24 slots</span>
          </div>
        </div>
      </div>

      {/* Telemetry MetricStrip */}
      <MetricStrip className="grid-cols-1 sm:grid-cols-3">
        <MetricCell label="Accepted" value={`${metrics.acceptedRps} req/s`} tone="emerald" />
        <MetricCell
          label={bounded ? "HTTP 429 Shed" : "Zombie Backlog"}
          value={bounded ? `${metrics.shedRps} req/s` : `+${metrics.backlogPerSec}/s`}
          tone={bounded ? "amber" : "rose"}
        />
        <MetricCell label="Est. Latency" value={`${metrics.expectedLatencyMs} ms`} tone="neutral" />
      </MetricStrip>

      {/* Probes + Cold-Start (Hairline-Divided) */}
      <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 text-xs sm:grid-cols-2">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-foreground">/healthz vs /readyz Probes</h4>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="m1-hf-toggle"
              onClick={() => setHfWritable((v) => !v)}
              className="min-h-10 text-xs sm:min-h-7 sm:h-7"
            >
              {hfWritable ? "Unmount HF_HOME" : "Mount HF_HOME"}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="emerald" className="font-mono font-bold tabular-nums">
              /healthz: {probes.healthz}
            </Badge>
            <Badge
              tone={probes.readyz === 200 ? "emerald" : "rose"}
              data-testid="m1-readyz-badge"
              className="font-mono font-bold tabular-nums"
            >
              /readyz: {probes.readyz}
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">{probes.reason}</p>
        </div>

        <div className="space-y-2 border-t border-border pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
          <h4 className="text-xs font-bold text-foreground">
            Cold-Start: Baked vs Shared PVC ({COLD_START_COMPARISON.speedup}×)
          </h4>
          <div className="space-y-1.5 font-mono text-[11px] tabular-nums">
            <div>
              Baked 14GB Image:{" "}
              <b className="text-[var(--tone-rose)]">{COLD_START_COMPARISON.bakedSec}s</b>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--tone-rose)]/80" />
            <div>
              Shared HF_HOME PVC:{" "}
              <b className="text-[var(--tone-emerald)]">{COLD_START_COMPARISON.sharedPvcSec}s</b>
            </div>
            <div className="h-2 w-[6%] rounded-full bg-[var(--tone-emerald)]" />
          </div>
        </div>
      </div>
    </div>
  );
}
