import { useState } from "react";
import { maskThaiPii, pickEppEndpoint, simulateFailover, validateThaiIdChecksum } from "@/engine/m4Gateway";

export function M4GatewaySim() {
  const [rawPrompt, setRawPrompt] = useState("ตรวจสอบลูกค้า 1-1007-01234-56-1 โทร 081-234-5678");
  const [strictChecksum, setStrictChecksum] = useState(false);

  const [criticality, setCriticality] = useState<"Critical" | "Sheddable">("Critical");
  const [pod1Kv, setPod1Kv] = useState(90);
  const [pod1Queue, setPod1Queue] = useState(20);
  const [pod2Kv, setPod2Kv] = useState(20);
  const [pod2Queue, setPod2Queue] = useState(2);

  const [primaryLatencyMs, setPrimaryLatencyMs] = useState(120);
  const [primary503, setPrimary503] = useState(false);

  const pdpa = maskThaiPii(rawPrompt, strictChecksum);
  const sampleChecksumOk = validateThaiIdChecksum("1-1007-01234-56-1");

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
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-[var(--primary)]">1. Pre-Call PDPA Guardrail (Modulo-11: {String(sampleChecksumOk)})</span>
          <label className="flex items-center gap-1.5 text-[11px]">
            <input type="checkbox" checked={strictChecksum} onChange={(e) => setStrictChecksum(e.target.checked)} className="accent-sky-400" />
            Strict Modulo-11
          </label>
        </div>
        <input
          data-testid="m4-pdpa-input"
          type="text"
          value={rawPrompt}
          onChange={(e) => setRawPrompt(e.target.value)}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--elevated)] px-3 py-1.5 font-mono text-xs text-[var(--fg)]"
        />
        <div
          data-testid="m4-pdpa-output"
          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 font-mono text-[11px] text-emerald-300"
        >
          Sanitized (ก่อนเข้า Redis &amp; LLM): {pdpa.masked} <span className="text-[var(--muted)]">({pdpa.redactions} redactions)</span>
        </div>
      </div>

      {/* 2. EPP Endpoint Picker */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold">2. K8s GAIE v1 Endpoint Picker (EPP)</span>
          <div className="flex gap-1">
            {(["Critical", "Sheddable"] as const).map((c) => (
              <button
                key={c}
                type="button"
                data-testid={`m4-crit-${c.toLowerCase()}`}
                onClick={() => setCriticality(c)}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                  criticality === c ? "border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)]" : "border-[var(--border)] bg-[var(--elevated)] text-[var(--muted)]"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-[11px]">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2.5 space-y-1.5">
            <div className="font-bold flex justify-between">
              <span>Primary Pod</span>
              <span className="tabular-nums">S={epp.scores["vllm-primary-svc"]}</span>
            </div>
            <label className="block">KV: {pod1Kv}% <input type="range" min={10} max={98} value={pod1Kv} onChange={(e) => setPod1Kv(Number(e.target.value))} className="w-full accent-sky-400" /></label>
            <label className="block">Queue: {pod1Queue} <input type="range" min={0} max={32} value={pod1Queue} onChange={(e) => setPod1Queue(Number(e.target.value))} className="w-full accent-sky-400" /></label>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2.5 space-y-1.5">
            <div className="font-bold flex justify-between">
              <span>Secondary Pod</span>
              <span className="tabular-nums">S={epp.scores["vllm-secondary-svc"]}</span>
            </div>
            <label className="block">KV: {pod2Kv}% <input type="range" min={10} max={98} value={pod2Kv} onChange={(e) => setPod2Kv(Number(e.target.value))} className="w-full accent-emerald-400" /></label>
            <label className="block">Queue: {pod2Queue} <input type="range" min={0} max={32} value={pod2Queue} onChange={(e) => setPod2Queue(Number(e.target.value))} className="w-full accent-emerald-400" /></label>
          </div>
        </div>

        <div
          data-testid="m4-epp-winner"
          className={`rounded-lg border px-3 py-1.5 font-semibold tabular-nums ${
            epp.shed429 ? "border-amber-500/40 bg-amber-500/15 text-amber-400" : "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
          }`}
        >
          {epp.shed429 ? "HTTP 429 Load Shedding (Sheddable blocked @ KV ≥ 85%)" : `EPP Winner → ${epp.winnerId}`}
        </div>
      </div>

      {/* 3. Failover Drill */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold">3. Automated Failover (stream_timeout: 3.0s, num_retries: 0)</span>
          <label className="flex items-center gap-1.5 text-[11px]">
            <input type="checkbox" checked={primary503} onChange={(e) => setPrimary503(e.target.checked)} className="accent-rose-400" />
            Inject 503
          </label>
        </div>
        <label className="block">
          <div className="flex justify-between text-[11px]">
            <span className="text-[var(--muted)]">Primary Latency</span>
            <span className="tabular-nums font-bold">{primaryLatencyMs} ms</span>
          </div>
          <input type="range" min={50} max={5000} step={50} value={primaryLatencyMs} onChange={(e) => setPrimaryLatencyMs(Number(e.target.value))} className="w-full accent-rose-400" />
        </label>
        <div className="text-[11px] tabular-nums">
          Routed: <b className={failover.fallbackTriggered ? "text-amber-400" : "text-emerald-400"}>{failover.routedBackend}</b>
          {failover.fallbackTriggered ? " (Fallback Triggered — Prod ~3.0–3.5s / Mock ~60ms)" : " (Healthy Primary)"}
        </div>
      </div>
    </div>
  );
}
