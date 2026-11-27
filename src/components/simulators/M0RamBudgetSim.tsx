import { useState } from "react";
import { MACHINE_PROFILES, calculateRamBudget, type MachineProfileId } from "@/engine/m0RamBudget";

export function M0RamBudgetSim() {
  const [profile, setProfile] = useState<MachineProfileId>("16gb");
  const [includeStack, setIncludeStack] = useState(true);
  const [vllm05b, setVllm05b] = useState(0);
  const [vllm15b, setVllm15b] = useState(0);
  const [mockPods, setMockPods] = useState(2);

  const res = calculateRamBudget({
    profile,
    includeStack,
    vllmCpu05bPods: vllm05b,
    vllmCpu15bPods: vllm15b,
    mockVllmPods: mockPods,
  });

  const pct = (gb: number) => Math.min(100, (gb / res.limitRamGb) * 100);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
              Hybrid 85/15 &amp; 16GB RAM Budget Planner
            </h3>
            <p className="text-[11px] text-[var(--muted)]">
              ทดสอบความแตกต่างระหว่างการรัน vllm-cpu หลาย Pod กับ Mock vLLM (&lt;80MB/Pod)
            </p>
          </div>
          <span
            data-testid="m0-ram-status"
            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
              res.status === "oom"
                ? "border-rose-500/40 bg-rose-500/15 text-rose-400"
                : res.status === "tight"
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-400"
                  : "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
            }`}
          >
            {res.status === "oom" ? `OOM FREEZE (${res.totalRamGb} GB)` : `SAFE (${res.totalRamGb} / ${res.limitRamGb} GB)`}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(MACHINE_PROFILES) as MachineProfileId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setProfile(id)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                profile === id
                  ? "border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)]"
                  : "border-[var(--border)] bg-[var(--elevated)] text-[var(--muted)]"
              }`}
            >
              {MACHINE_PROFILES[id].label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="m0-preset-oom"
            onClick={() => {
              setProfile("16gb");
              setIncludeStack(true);
              setVllm05b(0);
              setVllm15b(2);
              setMockPods(0);
            }}
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-400"
          >
            Preset: 16GB OOM Trap (2× 1.5B)
          </button>
          <button
            type="button"
            data-testid="m0-preset-safe"
            onClick={() => {
              setProfile("16gb");
              setIncludeStack(true);
              setVllm05b(0);
              setVllm15b(0);
              setMockPods(2);
            }}
            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400"
          >
            Preset: 16GB Mock Safe (6.36 GB)
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <input type="checkbox" checked={includeStack} onChange={(e) => setIncludeStack(e.target.checked)} className="accent-sky-400" />
            <span>Prom + Redis + GW</span>
          </label>
          <label className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2 space-y-1">
            <span className="text-[11px] text-[var(--muted)] block">vllm-cpu 0.5B</span>
            <input type="number" min={0} max={4} value={vllm05b} onChange={(e) => setVllm05b(Math.max(0, Number(e.target.value)))} className="w-full rounded bg-[var(--card)] px-2 py-0.5 tabular-nums" />
          </label>
          <label className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2 space-y-1">
            <span className="text-[11px] text-[var(--muted)] block">vllm-cpu 1.5B</span>
            <input type="number" min={0} max={4} value={vllm15b} onChange={(e) => setVllm15b(Math.max(0, Number(e.target.value)))} className="w-full rounded bg-[var(--card)] px-2 py-0.5 tabular-nums" />
          </label>
          <label className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2 space-y-1">
            <span className="text-[11px] text-[var(--muted)] block">Mock vLLM Pods</span>
            <input type="number" min={0} max={8} value={mockPods} onChange={(e) => setMockPods(Math.max(0, Number(e.target.value)))} className="w-full rounded bg-[var(--card)] px-2 py-0.5 tabular-nums" />
          </label>
        </div>

        {/* Stacked RAM Bar */}
        <div className="space-y-1.5">
          <div className="flex h-4 w-full overflow-hidden rounded-full border border-[var(--border)] bg-[var(--elevated)]">
            <div style={{ width: `${pct(res.osKindGb + res.stackGb)}%` }} className="bg-sky-500" title="OS/Kind + Stack" />
            <div style={{ width: `${pct(res.vllm05bGb + res.vllm15bGb)}%` }} className="bg-rose-500" title="vllm-cpu Pods" />
            <div style={{ width: `${pct(res.mockGb)}%` }} className="bg-emerald-500" title="Mock vLLM Pods" />
          </div>
          <p className="text-[11px] text-[var(--muted)]">{res.warning}</p>
        </div>
      </div>
    </div>
  );
}
