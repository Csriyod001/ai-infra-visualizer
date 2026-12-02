import { useEffect, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { StatusBanner } from "@/components/ui/status-banner";
import { Switch } from "@/components/ui/switch";
import {
  extractThaiIdCandidates,
  maskPostCallOutput,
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
  const [postCallEnabled, setPostCallEnabled] = useState(true);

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
  const simulatedModelEcho = `ยืนยันข้อมูล: ${rawPrompt}`;
  const postCall = postCallEnabled
    ? maskPostCallOutput(simulatedModelEcho, strictChecksum)
    : {
        masked: simulatedModelEcho,
        outputRedactions: 0,
        hook: "async_post_call_success_hook" as const,
        defenseLayers: [],
      };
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
    <div className="space-y-4 text-xs">
      {/* 1. Pre-Call PDPA Guardrail */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 data-testid="m4-checksum-status" className="text-xs font-bold text-[var(--tone-cyan)]">
            1. Pre-Call PDPA Guardrail (Modulo-11: {checksumStatus})
          </h3>
        </div>

        <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
          <label htmlFor="m4-strict-checksum" className="cursor-pointer font-medium text-foreground">
            Strict Modulo-11 Checksum Validation
          </label>
          <Switch
            id="m4-strict-checksum"
            checked={strictChecksum}
            onCheckedChange={setStrictChecksum}
          />
        </div>

        <div>
          <label htmlFor="m4-pdpa-input" className="sr-only">
            ข้อความทดสอบ PDPA Guardrail
          </label>
          <Input
            id="m4-pdpa-input"
            data-testid="m4-pdpa-input"
            type="text"
            value={rawPrompt}
            onChange={(e) => setRawPrompt(e.target.value)}
            className="font-mono text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="m4-sample-standard"
            onClick={() => setRawPrompt("ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678")}
            className="h-8 text-[11px]"
          >
            มาตรฐาน
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="m4-sample-contiguous"
            onClick={() => setRawPrompt("เลขบัตร1100701234561ครับ โทร0812345678")}
            className="h-8 text-[11px]"
          >
            ติดอักษรไทย
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="m4-sample-obfuscated"
            onClick={() => setRawPrompt("ลูกค้า ๑–๑๐๐๗–\u200b๐๑๒๓๔–๕๖–๑ โทร ๐๘๑-๒๓๔-๕๖๗๘")}
            className="h-8 text-[11px]"
          >
            เลขไทย + Zero-Width
          </Button>
        </div>

        <StatusBanner
          tone="emerald"
          data-testid="m4-pdpa-output"
          icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
          className="font-mono text-[11px] font-medium break-words"
        >
          Sanitized (pre_call ก่อนเข้า Redis &amp; LLM): {pdpa.masked}{" "}
          <span className="text-muted-foreground">({pdpa.redactions} redactions)</span>
        </StatusBanner>

        <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
          <label htmlFor="m4-postcall-switch" className="cursor-pointer font-medium text-foreground">
            post_call Defense-in-Depth (async_post_call_success_hook)
          </label>
          <Switch
            id="m4-postcall-switch"
            data-testid="m4-postcall-toggle"
            checked={postCallEnabled}
            onCheckedChange={setPostCallEnabled}
          />
        </div>

        <StatusBanner
          tone={postCallEnabled ? "cyan" : "amber"}
          data-testid="m4-postcall-status"
          icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
          className="font-mono text-[11px] font-medium break-words"
        >
          {postCallEnabled
            ? `post_call (Non-streaming): ${postCall.masked} (${postCall.outputRedactions} output redactions) · Prod: Layer-2 NER + Layer-3 SSE 24-char buffer`
            : "post_call Hook ปิดอยู่ — ควรเปิด Defense-in-Depth คู่กับ Layer-2 NER & Layer-3 SSE Buffer"}
        </StatusBanner>
      </div>

      {/* 2. EPP Endpoint Picker */}
      <div className="space-y-3 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-foreground">2. K8s GAIE v1.0.0 Endpoint Picker (EPP)</h3>
            <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
              InferenceObjective (v1alpha2 · spec.poolRef: vllm-qwen-pool) · Header: x-gateway-inference-objective:{" "}
              {criticality === "Critical" ? "qwen-tier-realtime (+100)" : "qwen-tier-batch (-10)"} · Overlay: ai-inference-gateway:8080/v1 (~1–2 ms hop)
            </p>
          </div>
          <div className="flex gap-1.5">
            {(["Critical", "Sheddable"] as const).map((c) => (
              <Button
                key={c}
                type="button"
                size="sm"
                variant={criticality === c ? "default" : "outline"}
                data-testid={`m4-crit-${c.toLowerCase()}`}
                onClick={() => setCriticality(c)}
                className="h-9 text-xs sm:h-8"
              >
                {c}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 text-[11px] sm:grid-cols-2">
          <div className="space-y-2.5 rounded-[var(--radius-control)] border border-border bg-secondary/40 p-3">
            <div className="flex justify-between font-bold text-foreground">
              <span>Primary Pod</span>
              <span className="font-mono tabular-nums">S={epp.scores["vllm-primary-svc"]}</span>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-muted-foreground">
                <span>KV</span>
                <span className="font-mono font-semibold tabular-nums text-foreground">{pod1Kv}%</span>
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
                <span className="font-mono font-semibold tabular-nums text-foreground">{pod1Queue}</span>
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

          <div className="space-y-2.5 rounded-[var(--radius-control)] border border-border bg-secondary/40 p-3">
            <div className="flex justify-between font-bold text-foreground">
              <span>Secondary Pod</span>
              <span className="font-mono tabular-nums">S={epp.scores["vllm-secondary-svc"]}</span>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-muted-foreground">
                <span>KV</span>
                <span className="font-mono font-semibold tabular-nums text-foreground">{pod2Kv}%</span>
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
                <span className="font-mono font-semibold tabular-nums text-foreground">{pod2Queue}</span>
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

        <StatusBanner
          tone={epp.shed429 ? "amber" : "emerald"}
          data-testid="m4-epp-winner"
          className="font-mono font-semibold tabular-nums"
        >
          {epp.shed429
            ? "HTTP 429 Load Shedding (Sheddable blocked @ KV ≥ 85%)"
            : `EPP Winner → ${epp.winnerId}`}
        </StatusBanner>
      </div>

      {/* 3. Automated Failover Drill */}
      <div className="space-y-2.5 border-t border-border pt-4">
        <h3 className="text-xs font-bold text-foreground">
          3. Automated Failover (stream_timeout: 3.0s, num_retries: 0)
        </h3>

        <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
          <label htmlFor="m4-inject-503" className="cursor-pointer font-medium text-foreground">
            Inject HTTP 503 on Primary
          </label>
          <Switch
            id="m4-inject-503"
            checked={primary503}
            onCheckedChange={setPrimary503}
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-muted-foreground">Primary Latency</span>
            <span className="font-mono font-bold tabular-nums text-foreground">{primaryLatencyMs} ms</span>
          </div>
          <Slider
            aria-label="Primary backend latency milliseconds"
            min={50}
            max={5000}
            step={50}
            value={[primaryLatencyMs]}
            onValueChange={([v]) => setPrimaryLatencyMs(v)}
          />
          <div className="flex justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
            <span>50 ms</span>
            <span>5,000 ms</span>
          </div>
        </div>

        <StatusBanner
          tone={failover.fallbackTriggered ? "amber" : "emerald"}
          icon={
            failover.fallbackTriggered ? (
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            )
          }
          className="font-mono text-[11px] tabular-nums"
        >
          Routed: <b>{failover.routedBackend}</b>
          {failover.fallbackTriggered
            ? " (Fallback Triggered — Prod ~3.0–3.5s / Mock ~60ms)"
            : " (Healthy Primary)"}
        </StatusBanner>
      </div>
    </div>
  );
}
