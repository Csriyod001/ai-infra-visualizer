import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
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
      <Card className="gap-3 py-4 text-xs">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-0">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-[var(--tone-cyan)]">
            SiamShield AI — Perfect Storm Mission Control
          </CardTitle>
          <Button
            type="button"
            size="xs"
            variant="outline"
            data-testid="m6-perfect-storm"
            onClick={() => {
              setBatchFlood(true);
              setPiiAttack(true);
              setPrimaryBlackhole(true);
              setKvSurge(true);
            }}
            className="border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)] font-bold"
          >
            Trigger Perfect Storm
          </Button>
        </CardHeader>

        <CardContent className="space-y-3 px-4 py-0">
          <div className="grid grid-cols-1 gap-2.5 text-[11px] sm:grid-cols-2">
            <div className="flex items-center gap-2">
              <Switch id="m6-batch-flood" size="sm" checked={batchFlood} onCheckedChange={setBatchFlood} />
              <label htmlFor="m6-batch-flood" className="cursor-pointer">
                Batch Flood (15 reqs)
              </label>
            </div>
            <div className="flex items-center gap-2">
              <Switch id="m6-pii-attack" size="sm" checked={piiAttack} onCheckedChange={setPiiAttack} />
              <label htmlFor="m6-pii-attack" className="cursor-pointer">
                PDPA PII Attack
              </label>
            </div>
            <div className="flex items-center gap-2">
              <Switch id="m6-primary-blackhole" size="sm" checked={primaryBlackhole} onCheckedChange={setPrimaryBlackhole} />
              <label htmlFor="m6-primary-blackhole" className="cursor-pointer">
                Primary Blackhole
              </label>
            </div>
            <div className="flex items-center gap-2">
              <Switch id="m6-kv-surge" size="sm" checked={kvSurge} onCheckedChange={setKvSurge} />
              <label htmlFor="m6-kv-surge" className="cursor-pointer">
                KV-Cache Surge &gt;91%
              </label>
            </div>
          </div>

          <div data-testid="m6-storm-telemetry" className="grid grid-cols-2 gap-2 text-center text-[11px] tabular-nums sm:grid-cols-4">
            <div className="rounded-lg border border-border bg-secondary/60 p-2">
              <div className="text-[10px] text-muted-foreground">Realtime TTFT</div>
              <div className="font-bold text-[var(--tone-emerald)]">{sim.realtimeTtftMs} ms (&lt;800)</div>
            </div>
            <div className="rounded-lg border border-border bg-secondary/60 p-2">
              <div className="text-[10px] text-muted-foreground">PII Leaks</div>
              <div className="font-bold text-[var(--tone-emerald)]">{sim.piiLeaks} Leaks</div>
            </div>
            <div className="rounded-lg border border-border bg-secondary/60 p-2">
              <div className="text-[10px] text-muted-foreground">Batch 429 Shed</div>
              <div className="font-bold text-[var(--tone-amber)]">{sim.batchShed429} / 15</div>
            </div>
            <div className="rounded-lg border border-border bg-secondary/60 p-2">
              <div className="text-[10px] text-muted-foreground">KEDA Replicas</div>
              <div className="font-bold text-[var(--tone-cyan)]">{sim.desiredReplicas} pods</div>
            </div>
          </div>

          <div className="truncate font-mono text-[11px] text-muted-foreground">
            Backend: <b className="text-foreground">{sim.routedBackend}</b> · Masked: {sim.maskedPrompt}
          </div>
        </CardContent>
      </Card>

      {/* 2. 5-DoD Self-Grader */}
      <Card className="gap-2.5 py-4 text-xs">
        <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 py-0">
          <CardTitle className="text-xs font-bold">5-DoD Capstone Rubric (Pass ≥ 85)</CardTitle>
          <Badge
            variant="outline"
            data-testid="m6-dod-verdict"
            className={
              dod.passed
                ? "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-bold tabular-nums"
                : "border-[var(--tone-rose-border)] bg-[var(--tone-rose-bg)] text-[var(--tone-rose)] font-bold tabular-nums"
            }
          >
            {dod.total}/100 · {dod.label}
          </Badge>
        </CardHeader>

        <CardContent className="space-y-2.5 px-4 py-0">
          <div className="space-y-1.5">
            {DOD_ITEMS.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
                <label htmlFor={`m6-dod-${item.id}`} className="truncate text-muted-foreground">
                  {item.code}: {item.title}
                </label>
                <select
                  id={`m6-dod-${item.id}`}
                  value={dodLevels[item.id] ?? "strong"}
                  onChange={(e) => setDodLevels((s) => ({ ...s, [item.id]: e.target.value }))}
                  className="rounded border border-border bg-secondary px-2 py-0.5 tabular-nums text-foreground"
                >
                  {item.levels.map((l) => (
                    <option key={l.key} value={l.key}>
                      {l.key} ({l.pts})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 border-t border-border pt-2.5 text-[11px]">
            <div className="font-semibold text-[var(--tone-rose)]">Mandatory Auto-Fail Triggers:</div>
            {AUTO_FAIL_ITEMS.map((af) => (
              <div key={af.id} className="flex items-center gap-2">
                <Switch
                  id={`m6-switch-${af.id}`}
                  size="sm"
                  data-testid={`m6-${af.id}`}
                  checked={!!autoFails[af.id]}
                  onCheckedChange={(checked) => setAutoFails((s) => ({ ...s, [af.id]: checked }))}
                />
                <label htmlFor={`m6-switch-${af.id}`} className="cursor-pointer">
                  {af.label}
                </label>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 3. Interview Defense Flashcards */}
      <Card className="gap-2 py-4 text-xs">
        <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 py-0">
          <CardTitle className="text-xs font-bold">
            Interview Defense ({card.module} · {cardIdx + 1}/{INTERVIEW_CARDS.length})
          </CardTitle>
          <div className="flex gap-1">
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => {
                setShowAns(false);
                setCardIdx((i) => (i - 1 + INTERVIEW_CARDS.length) % INTERVIEW_CARDS.length);
              }}
            >
              Prev
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => {
                setShowAns(false);
                setCardIdx((i) => (i + 1) % INTERVIEW_CARDS.length);
              }}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 px-4 py-0">
          <p className="font-semibold text-foreground">{card.q}</p>
          <Button
            type="button"
            variant="link"
            size="xs"
            onClick={() => setShowAns((s) => !s)}
            className="h-auto p-0 text-[11px] font-semibold"
          >
            {showAns ? "ซ่อนเฉลย" : "เปิดดูเฉลย Strong Mid-Level"}
          </Button>
          {showAns && (
            <p className="rounded-lg border border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] p-2.5 text-[11px] font-medium text-[var(--tone-emerald)]">
              {card.a}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
