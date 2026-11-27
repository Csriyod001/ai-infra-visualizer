import { useState } from "react";
import {
  AUTO_FAIL_ITEMS,
  DOD_ITEMS,
  INTERVIEW_CARDS,
  computeDodScore,
  simulateSiamShield,
} from "@/engine/m6Siamshield";

export function M6SiamShieldSim() {
  const [batchFlood, setBatchFlood] = useState(false);
  const [piiAttack, setPiiAttack] = useState(true);
  const [primaryBlackhole, setPrimaryBlackhole] = useState(false);
  const [kvSurge, setKvSurge] = useState(false);

  const [dodLevels, setDodLevels] = useState<Record<string, string>>({
    dod1: "strong",
    dod2: "strong",
    dod3: "strong",
    dod4: "strong",
    dod5: "strong",
  });
  const [autoFails, setAutoFails] = useState<Record<string, boolean>>({});
  const [cardIdx, setCardIdx] = useState(0);
  const [showAns, setShowAns] = useState(false);

  const sim = simulateSiamShield({ batchFlood, piiAttack, primaryBlackhole, kvSurge });
  const dod = computeDodScore(dodLevels, autoFails);
  const card = INTERVIEW_CARDS[cardIdx];

  return (
    <div className="space-y-4">
      {/* 1. SiamShield Perfect Storm Mission Control */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold uppercase tracking-wider text-[var(--primary)]">
            SiamShield AI — Perfect Storm Mission Control
          </h3>
          <button
            type="button"
            data-testid="m6-perfect-storm"
            onClick={() => {
              setBatchFlood(true);
              setPiiAttack(true);
              setPrimaryBlackhole(true);
              setKvSurge(true);
            }}
            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-400"
          >
            Trigger Perfect Storm
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={batchFlood} onChange={(e) => setBatchFlood(e.target.checked)} className="accent-amber-400" /> Batch Flood (15 reqs)</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={piiAttack} onChange={(e) => setPiiAttack(e.target.checked)} className="accent-emerald-400" /> PDPA PII Attack</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={primaryBlackhole} onChange={(e) => setPrimaryBlackhole(e.target.checked)} className="accent-rose-400" /> Primary Blackhole</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={kvSurge} onChange={(e) => setKvSurge(e.target.checked)} className="accent-rose-400" /> KV-Cache Surge &gt;91%</label>
        </div>

        <div data-testid="m6-storm-telemetry" className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center tabular-nums text-[11px]">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <div className="text-[10px] text-[var(--muted)]">Realtime TTFT</div>
            <div className="font-bold text-emerald-400">{sim.realtimeTtftMs} ms (&lt;800)</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <div className="text-[10px] text-[var(--muted)]">PII Leaks</div>
            <div className="font-bold text-emerald-400">{sim.piiLeaks} Leaks</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <div className="text-[10px] text-[var(--muted)]">Batch 429 Shed</div>
            <div className="font-bold text-amber-400">{sim.batchShed429} / 15</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-2">
            <div className="text-[10px] text-[var(--muted)]">KEDA Replicas</div>
            <div className="font-bold text-sky-400">{sim.desiredReplicas} pods</div>
          </div>
        </div>
        <div className="text-[11px] font-mono text-[var(--muted)] truncate">
          Backend: <b className="text-[var(--fg)]">{sim.routedBackend}</b> · Masked: {sim.maskedPrompt}
        </div>
      </div>

      {/* 2. 5-DoD Self-Grader */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold">5-DoD Capstone Rubric (Pass ≥ 85)</span>
          <span
            data-testid="m6-dod-verdict"
            className={`rounded-full border px-2.5 py-0.5 font-bold tabular-nums ${
              dod.passed ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400" : "border-rose-500/40 bg-rose-500/15 text-rose-400"
            }`}
          >
            {dod.total}/100 · {dod.label}
          </span>
        </div>

        <div className="space-y-1.5">
          {DOD_ITEMS.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate text-[var(--muted)]">{item.code}: {item.title}</span>
              <select
                value={dodLevels[item.id] ?? "strong"}
                onChange={(e) => setDodLevels((s) => ({ ...s, [item.id]: e.target.value }))}
                className="rounded border border-[var(--border)] bg-[var(--elevated)] px-2 py-0.5 tabular-nums"
              >
                {item.levels.map((l) => (
                  <option key={l.key} value={l.key}>{l.key} ({l.pts})</option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="border-t border-[var(--border)] pt-2 space-y-1 text-[11px]">
          <div className="font-semibold text-rose-400">Mandatory Auto-Fail Triggers:</div>
          {AUTO_FAIL_ITEMS.map((af) => (
            <label key={af.id} className="flex items-center gap-1.5">
              <input
                data-testid={`m6-${af.id}`}
                type="checkbox"
                checked={!!autoFails[af.id]}
                onChange={(e) => setAutoFails((s) => ({ ...s, [af.id]: e.target.checked }))}
                className="accent-rose-500"
              />
              <span>{af.label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* 3. Interview Defense Flashcards */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold">Interview Defense ({card.module} · {cardIdx + 1}/{INTERVIEW_CARDS.length})</span>
          <div className="flex gap-1">
            <button type="button" onClick={() => { setShowAns(false); setCardIdx((i) => (i - 1 + INTERVIEW_CARDS.length) % INTERVIEW_CARDS.length); }} className="rounded border border-[var(--border)] bg-[var(--elevated)] px-2 py-0.5">Prev</button>
            <button type="button" onClick={() => { setShowAns(false); setCardIdx((i) => (i + 1) % INTERVIEW_CARDS.length); }} className="rounded border border-[var(--border)] bg-[var(--elevated)] px-2 py-0.5">Next</button>
          </div>
        </div>
        <p className="font-semibold text-[var(--fg)]">{card.q}</p>
        <button type="button" onClick={() => setShowAns((s) => !s)} className="text-[11px] font-semibold text-[var(--primary)] underline">
          {showAns ? "ซ่อนเฉลย" : "เปิดดูเฉลย Strong Mid-Level"}
        </button>
        {showAns && <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-300">{card.a}</p>}
      </div>
    </div>
  );
}
