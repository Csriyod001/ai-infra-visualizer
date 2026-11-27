import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  extractThaiIdCandidates,
  maskThaiPii,
  pickEppEndpoint,
  simulateFailover,
  validateThaiIdChecksum,
} from "@/engine/m4Gateway";
import { useHandbookStore } from "@/store/useHandbookStore";

export function M4GatewaySim() {
  const simPreset = useHandbookStore((s) => s.simPreset);
  const [rawPrompt, setRawPrompt] = useState("ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678");
  const [strictChecksum, setStrictChecksum] = useState(false);

  const [criticality, setCriticality] = useState<"Critical" | "Sheddable">("Critical");
  const [pod1Kv, setPod1Kv] = useState(90);
  const [pod1Queue, setPod1Queue] = useState(20);
  const [pod2Kv, setPod2Kv] = useState(20);
  const [pod2Queue, setPod2Queue] = useState(2);

  const [primaryLatencyMs, setPrimaryLatencyMs] = useState(120);
  const [primary503, setPrimary503] = useState(false);

  useEffect(() => {
    if (!simPreset || simPreset.chapterId !== "m4") return;
    if (simPreset.presetId === "pdpa-strict") {
      setStrictChecksum(true);
    } else if (simPreset.presetId === "epp-sheddable") {
      setCriticality("Sheddable");
      setPod1Kv(91);
      setPod2Kv(89);
    } else if (simPreset.presetId === "failover-spike") {
      setPrimaryLatencyMs(3500);
    }
  }, [simPreset]);

  const pdpa = maskThaiPii(rawPrompt, strictChecksum);
  const idCandidates = extractThaiIdCandidates(rawPrompt);
  const checksumStatus =
    idCandidates.length === 0
      ? "N/A"
      : idCandidates.every((id) => validateThaiIdChecksum(id))
        ? "Valid"
        : "Invalid Checksum";

  const epp = pickEppEndpoint(
    [
      { id: "vllm-primary-svc", prefixHitRatio: 0.9, waitingQueue: pod1Queue, kvCacheUsage: pod1Kv / 100 },
      { id: "vllm-secondary-svc", prefixHitRatio: 0.7, waitingQueue: pod2Queue, kvCacheUsage: pod2Kv / 100 },
    ],
    criticality,
  );

  const failover = simulateFailover({ primaryLatencyMs, primaryHttp503: primary503, streamTimeoutMs: 3000 });

  return (
    <div className="space-y-4">
      {/* 1. Pre-call PDPA Guardrail */}
      <Card className="gap-2.5 py-4 text-xs">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-0">
          <CardTitle data-testid="m4-checksum-status" className="text-xs font-bold text-[var(--tone-cyan)]">
            1. Pre-Call PDPA Guardrail (Modulo-11: {checksumStatus})
          </CardTitle>
          <div className="flex items-center gap-2 text-[11px]">
            <Switch
              id="m4-strict-checksum"
              size="sm"
              checked={strictChecksum}
              onCheckedChange={setStrictChecksum}
            />
            <label htmlFor="m4-strict-checksum" className="cursor-pointer">
              Strict Modulo-11
            </label>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5 px-4 py-0">
          <div>
            <label htmlFor="m4-pdpa-input" className="sr-only">
              ข้อความทดสอบ PDPA Guardrail
            </label>
            <input
              id="m4-pdpa-input"
              data-testid="m4-pdpa-input"
              type="text"
              value={rawPrompt}
              onChange={(e) => setRawPrompt(e.target.value)}
              className="w-full rounded-lg border border-border bg-secondary px-3 py-1.5 font-mono text-xs text-foreground"
            />
          </div>
          <div
            data-testid="m4-pdpa-output"
            className="rounded-lg border border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] p-2.5 font-mono text-[11px] font-medium text-[var(--tone-emerald)]"
          >
            Sanitized (ก่อนเข้า Redis &amp; LLM): {pdpa.masked}{" "}
            <span className="text-muted-foreground">({pdpa.redactions} redactions)</span>
          </div>
        </CardContent>
      </Card>

      {/* 2. EPP Endpoint Picker */}
      <Card className="gap-2.5 py-4 text-xs">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-0">
          <CardTitle className="text-xs font-bold">2. K8s GAIE v1 Endpoint Picker (EPP)</CardTitle>
          <div className="flex gap-1">
            {(["Critical", "Sheddable"] as const).map((c) => (
              <Button
                key={c}
                type="button"
                size="xs"
                variant={criticality === c ? "default" : "outline"}
                data-testid={`m4-crit-${c.toLowerCase()}`}
                onClick={() => setCriticality(c)}
                className="text-[11px]"
              >
                {c}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="space-y-2.5 px-4 py-0">
          <div className="grid grid-cols-1 gap-3 text-[11px] sm:grid-cols-2">
            <div className="space-y-2.5 rounded-lg border border-border bg-secondary/60 p-3">
              <div className="flex justify-between font-bold">
                <span>Primary Pod</span>
                <span className="tabular-nums">S={epp.scores["vllm-primary-svc"]}</span>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-muted-foreground">
                  <span>KV</span>
                  <span className="font-semibold text-foreground tabular-nums">{pod1Kv}%</span>
                </div>
                <Slider
                  aria-label="Primary Pod KV cache percentage"
                  min={10}
                  max={98}
                  step={1}
                  value={[pod1Kv]}
                  onValueChange={([v]) => setPod1Kv(v)}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-muted-foreground">
                  <span>Queue</span>
                  <span className="font-semibold text-foreground tabular-nums">{pod1Queue}</span>
                </div>
                <Slider
                  aria-label="Primary Pod queue depth"
                  min={0}
                  max={32}
                  step={1}
                  value={[pod1Queue]}
                  onValueChange={([v]) => setPod1Queue(v)}
                />
              </div>
            </div>

            <div className="space-y-2.5 rounded-lg border border-border bg-secondary/60 p-3">
              <div className="flex justify-between font-bold">
                <span>Secondary Pod</span>
                <span className="tabular-nums">S={epp.scores["vllm-secondary-svc"]}</span>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-muted-foreground">
                  <span>KV</span>
                  <span className="font-semibold text-foreground tabular-nums">{pod2Kv}%</span>
                </div>
                <Slider
                  aria-label="Secondary Pod KV cache percentage"
                  min={10}
                  max={98}
                  step={1}
                  value={[pod2Kv]}
                  onValueChange={([v]) => setPod2Kv(v)}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-muted-foreground">
                  <span>Queue</span>
                  <span className="font-semibold text-foreground tabular-nums">{pod2Queue}</span>
                </div>
                <Slider
                  aria-label="Secondary Pod queue depth"
                  min={0}
                  max={32}
                  step={1}
                  value={[pod2Queue]}
                  onValueChange={([v]) => setPod2Queue(v)}
                />
              </div>
            </div>
          </div>

          <div
            data-testid="m4-epp-winner"
            className={`rounded-lg border px-3 py-1.5 font-semibold tabular-nums ${
              epp.shed429
                ? "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber)]"
                : "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)]"
            }`}
          >
            {epp.shed429
              ? "HTTP 429 Load Shedding (Sheddable blocked @ KV ≥ 85%)"
              : `EPP Winner → ${epp.winnerId}`}
          </div>
        </CardContent>
      </Card>

      {/* 3. Failover Drill */}
      <Card className="gap-2.5 py-4 text-xs">
        <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 py-0">
          <CardTitle className="text-xs font-bold">
            3. Automated Failover (stream_timeout: 3.0s, num_retries: 0)
          </CardTitle>
          <div className="flex items-center gap-2 text-[11px]">
            <Switch
              id="m4-inject-503"
              size="sm"
              checked={primary503}
              onCheckedChange={setPrimary503}
            />
            <label htmlFor="m4-inject-503" className="cursor-pointer">
              Inject 503
            </label>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5 px-4 py-0">
          <div className="space-y-2">
            <div className="flex justify-between text-[11px]">
              <span className="text-muted-foreground">Primary Latency</span>
              <span className="font-bold tabular-nums">{primaryLatencyMs} ms</span>
            </div>
            <Slider
              aria-label="Primary backend latency milliseconds"
              min={50}
              max={5000}
              step={50}
              value={[primaryLatencyMs]}
              onValueChange={([v]) => setPrimaryLatencyMs(v)}
            />
          </div>
          <div className="text-[11px] tabular-nums">
            Routed:{" "}
            <b className={failover.fallbackTriggered ? "text-[var(--tone-amber)]" : "text-[var(--tone-emerald)]"}>
              {failover.routedBackend}
            </b>
            {failover.fallbackTriggered
              ? " (Fallback Triggered — Prod ~3.0–3.5s / Mock ~60ms)"
              : " (Healthy Primary)"}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
