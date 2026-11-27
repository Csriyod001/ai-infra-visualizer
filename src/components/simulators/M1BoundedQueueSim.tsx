import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

export function M1BoundedQueueSim({ isActive = true }: { isActive?: boolean }) {
  const simPreset = useHandbookStore((s) => s.simPreset);
  const [arrivalRate, setArrivalRate] = useState(50);
  const [maxConcurrent, setMaxConcurrent] = useState(8);
  const [bounded, setBounded] = useState(true);
  const [hfWritable, setHfWritable] = useState(true);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);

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

      // Gate barrier
      ctx.strokeStyle = bounded ? "#10b981" : "#f43f5e";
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
        ctx.fillStyle = p.state === "ok" ? "#10b981" : p.state === "shed" ? "#f59e0b" : "#38bdf8";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    [arrivalRate, bounded, metrics.capacityRps, speed],
  );

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    let raf = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    const FIXED_STEP_MS = 1000 / 60;

    if (!running || !isActive || reduced) {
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
  }, [isActive, running, stepAndRender]);

  return (
    <div className="space-y-4">
      <Card className="gap-3 py-4">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-0">
          <div>
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-[var(--tone-cyan)]">
              Bounded Semaphore Queue (HTTP 429) &amp; Little&apos;s Law
            </CardTitle>
            <CardDescription className="text-[11px] tabular-nums">
              Capacity μ = C_max / 0.5s = {metrics.capacityRps} req/s · Shed 429: {metrics.shedRps} req/s
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="m1-bounded-toggle"
              onClick={() => setBounded((b) => !b)}
              className={
                bounded
                  ? "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-semibold"
                  : "border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)] font-semibold"
              }
            >
              {bounded ? "Bounded (HTTP 429)" : "Unbounded (Zombie OOM)"}
            </Button>
            <Button
              type="button"
              size="icon-xs"
              variant="outline"
              onClick={() => setRunning((r) => !r)}
              aria-label={running ? "Pause simulation" : "Play simulation"}
            >
              {running ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
            </Button>
            <Button
              type="button"
              size="icon-xs"
              variant="outline"
              onClick={() => {
                setRunning(false);
                stepAndRender(true);
              }}
              aria-label="Step simulation"
            >
              <StepForward className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 0.5 : 1))}
              aria-label="Cycle simulation speed"
              className="font-mono text-[10px] tabular-nums"
            >
              {speed}×
            </Button>
            <Button
              type="button"
              size="icon-xs"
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
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-3 px-4 py-0">
          <canvas
            ref={canvasRef}
            width={520}
            height={110}
            role="img"
            aria-label={`Queue simulation canvas: arrival ${arrivalRate} req/s, capacity ${metrics.capacityRps} req/s, ${bounded ? "bounded HTTP 429 shedding" : "unbounded backlog"}`}
            className="w-full rounded-lg border border-border bg-[var(--code-bg)]"
          />

          <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Arrival Rate (λ)</span>
                <span className="font-bold tabular-nums">{arrivalRate} req/s</span>
              </div>
              <Slider
                aria-label="Arrival Rate lambda"
                min={4}
                max={60}
                step={1}
                value={[arrivalRate]}
                onValueChange={([v]) => setArrivalRate(v)}
              />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Semaphore (C_max)</span>
                <span className="font-bold tabular-nums">{maxConcurrent} slots</span>
              </div>
              <Slider
                aria-label="Semaphore max concurrency"
                min={2}
                max={24}
                step={1}
                value={[maxConcurrent]}
                onValueChange={([v]) => setMaxConcurrent(v)}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
            <div className="rounded-lg border border-border bg-secondary/60 p-2">
              <div className="text-[10px] text-muted-foreground">Accepted</div>
              <div className="font-bold text-[var(--tone-emerald)]">{metrics.acceptedRps} req/s</div>
            </div>
            <div className="rounded-lg border border-border bg-secondary/60 p-2">
              <div className="text-[10px] text-muted-foreground">{bounded ? "HTTP 429 Shed" : "Zombie Backlog"}</div>
              <div className={`font-bold ${bounded ? "text-[var(--tone-amber)]" : "text-[var(--tone-rose)]"}`}>
                {bounded ? `${metrics.shedRps} req/s` : `+${metrics.backlogPerSec}/s`}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-secondary/60 p-2">
              <div className="text-[10px] text-muted-foreground">Est. Latency</div>
              <div className="font-bold text-foreground">{metrics.expectedLatencyMs} ms</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Probes + Cold-Start */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="gap-2 py-3.5 text-xs">
          <CardHeader className="flex flex-row items-center justify-between px-4 py-0">
            <CardTitle className="text-xs font-bold">/healthz vs /readyz Probes</CardTitle>
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="m1-hf-toggle"
              onClick={() => setHfWritable((v) => !v)}
            >
              {hfWritable ? "Unmount HF_HOME" : "Mount HF_HOME"}
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 px-4 py-0">
            <div className="flex flex-wrap gap-2 tabular-nums">
              <Badge
                variant="outline"
                className="border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-bold"
              >
                /healthz: {probes.healthz}
              </Badge>
              <Badge
                variant="outline"
                data-testid="m1-readyz-badge"
                className={
                  probes.readyz === 200
                    ? "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-bold"
                    : "border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)] font-bold"
                }
              >
                /readyz: {probes.readyz}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">{probes.reason}</p>
          </CardContent>
        </Card>

        <Card className="gap-2 py-3.5 text-xs tabular-nums">
          <CardHeader className="px-4 py-0">
            <CardTitle className="text-xs font-bold">
              Cold-Start: Baked vs Shared PVC ({COLD_START_COMPARISON.speedup}×)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 px-4 py-0 text-[11px]">
            <div>
              Baked 14GB Image: <b className="text-[var(--tone-rose)]">{COLD_START_COMPARISON.bakedSec}s</b>
            </div>
            <div className="h-2 w-full rounded bg-rose-500/80" />
            <div>
              Shared HF_HOME PVC: <b className="text-[var(--tone-emerald)]">{COLD_START_COMPARISON.sharedPvcSec}s</b>
            </div>
            <div className="h-2 w-[6%] rounded bg-emerald-500" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
