import { ArrowRight, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NumericStepper } from "@/components/ui/numeric-stepper";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { PrefixHashBlock, TraceSandboxConfig } from "@/engine/traceSchema";

interface TraceConfigSandboxProps {
  chapterId: string;
  scenarioId: string;
  config: TraceSandboxConfig;
  prefixHashChain?: PrefixHashBlock[];
  onChange: (patch: Partial<TraceSandboxConfig>) => void;
  onReset: () => void;
}

const SANDBOX_CHAPTERS = new Set(["m0", "m1", "m2", "m3", "m5"]);

export function hasSandboxControls(chapterId: string): boolean {
  return SANDBOX_CHAPTERS.has(chapterId);
}

export function TraceConfigSandbox({
  chapterId,
  scenarioId,
  config,
  prefixHashChain,
  onChange,
  onReset,
}: TraceConfigSandboxProps) {
  if (!hasSandboxControls(chapterId)) return null;

  const hasOverrides = Object.keys(config).length > 0;

  // Derived defaults matching scenario baselines
  const vllm15b = config.vllmCpu15bPods ?? (scenarioId === "m0-16gb-oom-trap" ? 2 : 0);
  const mockPods = config.mockVllmPods ?? (scenarioId === "m0-16gb-oom-trap" ? 0 : 2);

  const arrivalRate = config.arrivalRate ?? (scenarioId === "m1-normal-predict" ? 10 : 50);
  const bounded = config.bounded ?? true;
  const hfHomeWritable = config.hfHomeWritable ?? (scenarioId === "m1-unmount-hf-home" ? false : true);

  const enforceEager = config.enforceEager ?? false;
  const numReplicas = config.numReplicas ?? 4;
  const maxSurge = config.maxSurge ?? 1;

  const injectTimestamp = config.injectTimestamp ?? true;
  const enableApc = config.enableApc ?? (scenarioId !== "m3-config-a-recompute");
  const activeSeqs = config.activeSeqs ?? 20;

  const waitingQueue = config.waitingQueue ?? 18;
  const kvUsagePct = config.kvUsagePct ?? 94;

  const hitRatePct = prefixHashChain
    ? Math.round((prefixHashChain.filter((b) => b.hit).length / Math.max(1, prefixHashChain.length)) * 100)
    : null;

  return (
    <div
      data-testid="trace-config-sandbox"
      className="space-y-2.5 border-b border-border bg-secondary/25 px-3 py-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <SlidersHorizontal className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>Interactive Config Sandbox</span>
          {hasOverrides && (
            <Badge tone="cyan" className="font-mono text-[10px]">
              LIVE OVERRIDE
            </Badge>
          )}
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-testid="sandbox-reset"
          disabled={!hasOverrides}
          onClick={onReset}
          className="h-9 gap-1 px-2 text-[11px] sm:h-7"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Reset Sandbox
        </Button>
      </div>

      {chapterId === "m0" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1">
            <label htmlFor="sb-m0-15b" className="text-[11px] font-medium text-foreground">
              vllm-cpu 1.5B (9.5GB)
            </label>
            <NumericStepper
              id="sb-m0-15b"
              ariaLabel="Sandbox vllm-cpu 1.5B pods"
              value={vllm15b}
              min={0}
              max={3}
              onChange={(v) => onChange({ vllmCpu15bPods: v })}
            />
          </div>
          <div className="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1">
            <label htmlFor="sb-m0-mock" className="text-[11px] font-medium text-foreground">
              Mock vLLM (&lt;80MB)
            </label>
            <NumericStepper
              id="sb-m0-mock"
              ariaLabel="Sandbox Mock vLLM pods"
              value={mockPods}
              min={0}
              max={4}
              onChange={(v) => onChange({ mockVllmPods: v })}
            />
          </div>
        </div>
      )}

      {chapterId === "m1" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="flex min-h-10 flex-col justify-center gap-1 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">Arrival Rate λ</span>
              <span className="font-mono font-bold tabular-nums text-foreground">{arrivalRate} req/s</span>
            </div>
            <Slider
              aria-label="Sandbox arrival rate"
              min={10}
              max={80}
              step={5}
              value={[arrivalRate]}
              onValueChange={([v]) => onChange({ arrivalRate: v })}
            />
          </div>
          <label
            htmlFor="sb-m1-bounded"
            className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1"
          >
            <span className="text-[11px] font-medium text-foreground">Bounded 429</span>
            <Switch
              id="sb-m1-bounded"
              data-testid="sb-m1-bounded"
              checked={bounded}
              onCheckedChange={(v) => onChange({ bounded: v })}
            />
          </label>
          <label
            htmlFor="sb-m1-hf"
            className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1"
          >
            <span className="text-[11px] font-medium text-foreground">HF_HOME Writable</span>
            <Switch
              id="sb-m1-hf"
              data-testid="sb-m1-hf"
              checked={hfHomeWritable}
              onCheckedChange={(v) => onChange({ hfHomeWritable: v })}
            />
          </label>
        </div>
      )}

      {chapterId === "m2" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label
            htmlFor="sb-m2-eager"
            className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1"
          >
            <span className="font-mono text-[11px] font-medium text-foreground">--enforce-eager</span>
            <Switch
              id="sb-m2-eager"
              data-testid="sb-m2-eager"
              checked={enforceEager}
              onCheckedChange={(v) => onChange({ enforceEager: v })}
            />
          </label>
          <div className="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1">
            <label htmlFor="sb-m2-rep" className="text-[11px] font-medium text-foreground">
              Time-Slice Pods
            </label>
            <NumericStepper
              id="sb-m2-rep"
              ariaLabel="Sandbox time-slicing replicas"
              value={numReplicas}
              min={1}
              max={4}
              onChange={(v) => onChange({ numReplicas: v })}
            />
          </div>
          <label
            htmlFor="sb-m2-surge"
            className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1"
          >
            <span className="font-mono text-[11px] font-medium text-foreground">maxSurge: 1</span>
            <Switch
              id="sb-m2-surge"
              data-testid="sb-m2-surge"
              checked={maxSurge === 1}
              onCheckedChange={(v) => onChange({ maxSurge: v ? 1 : 0 })}
            />
          </label>
        </div>
      )}

      {chapterId === "m3" && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label
              htmlFor="sb-m3-ts"
              className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1"
            >
              <span className="text-[11px] font-medium text-foreground">Inject Timestamp</span>
              <Switch
                id="sb-m3-ts"
                data-testid="sb-m3-ts"
                checked={injectTimestamp}
                onCheckedChange={(v) => onChange({ injectTimestamp: v })}
              />
            </label>
            <label
              htmlFor="sb-m3-apc"
              className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1"
            >
              <span className="text-[11px] font-medium text-foreground">Enable APC</span>
              <Switch
                id="sb-m3-apc"
                data-testid="sb-m3-apc"
                checked={enableApc}
                onCheckedChange={(v) => onChange({ enableApc: v })}
              />
            </label>
            <div className="flex min-h-10 flex-col justify-center gap-1 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">Active Seqs</span>
                <span className="font-mono font-bold tabular-nums text-foreground">{activeSeqs}</span>
              </div>
              <Slider
                aria-label="Sandbox active sequences"
                min={4}
                max={32}
                step={2}
                value={[activeSeqs]}
                onValueChange={([v]) => onChange({ activeSeqs: v })}
              />
            </div>
          </div>

          {prefixHashChain && hitRatePct !== null && (
            <div
              data-testid="m3-prefix-hash-visualizer"
              className="space-y-1.5 rounded-[var(--radius-control)] border border-border bg-card p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold text-foreground">
                  Chained SHA-256 Prefix Block Hash (H_i = SHA256(H_&#123;i-1&#125; || Block_i))
                </span>
                <Badge
                  tone={hitRatePct === 100 ? "emerald" : "rose"}
                  data-testid="m3-hash-hit-rate"
                  className="font-mono text-[10px] font-bold tabular-nums"
                >
                  Prefix Hit Rate: {hitRatePct}%
                </Badge>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {prefixHashChain.map((blk, idx) => (
                  <div
                    key={blk.index}
                    className="flex flex-col gap-1 rounded-[var(--radius-control)] border p-2"
                    style={{
                      borderColor: blk.hit ? "var(--tone-emerald-border)" : "var(--tone-rose-border)",
                      backgroundColor: blk.hit ? "var(--tone-emerald-bg)" : "var(--tone-rose-bg)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-foreground">
                        {idx > 0 && <ArrowRight className="h-2.5 w-2.5 text-muted-foreground" aria-hidden="true" />}
                        {blk.label}
                      </span>
                      <Badge tone={blk.hit ? "emerald" : "rose"} className="font-mono text-[9px]">
                        {blk.hit ? "HIT" : idx === 0 ? "MISS" : "CASCADE MISS"}
                      </Badge>
                    </div>
                    <div className="truncate font-mono text-[10px] text-muted-foreground" title={blk.textPreview}>
                      {blk.textPreview}
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-foreground">
                      H{blk.index}: <b>{blk.currentHash}</b>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {chapterId === "m5" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="flex min-h-10 flex-col justify-center gap-1 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">Waiting Queue</span>
              <span className="font-mono font-bold tabular-nums text-foreground">{waitingQueue}</span>
            </div>
            <Slider
              aria-label="Sandbox waiting queue"
              min={0}
              max={30}
              step={1}
              value={[waitingQueue]}
              onValueChange={([v]) => onChange({ waitingQueue: v })}
            />
          </div>
          <div className="flex min-h-10 flex-col justify-center gap-1 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">KV Cache %</span>
              <span className="font-mono font-bold tabular-nums text-foreground">{kvUsagePct}%</span>
            </div>
            <Slider
              aria-label="Sandbox KV cache usage"
              min={20}
              max={98}
              step={1}
              value={[kvUsagePct]}
              onValueChange={([v]) => onChange({ kvUsagePct: v })}
            />
          </div>
        </div>
      )}
    </div>
  );
}
