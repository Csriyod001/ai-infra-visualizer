import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Flame, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetricCell, MetricStrip } from "@/components/ui/metric-strip";
import { Select } from "@/components/ui/select";
import { StatusBanner } from "@/components/ui/status-banner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AUTO_FAIL_ITEMS,
  DOD_ITEMS,
  INTERVIEW_CARDS,
  computeDodScore,
  simulateSiamShield,
} from "@/engine/m6Siamshield";
import { useHandbookStore } from "@/store/useHandbookStore";

type ModuleFilter = "ALL" | "M1" | "M2" | "M3" | "M4" | "M5" | "M6" | "M7";
const MODULE_FILTERS: ModuleFilter[] = ["ALL", "M1", "M2", "M3", "M4", "M5", "M6", "M7"];

export function M6SiamShieldSim() {
  const simPreset = useHandbookStore((s) => s.simPreset);
  const masteredCards = useHandbookStore((s) => s.masteredCards);
  const toggleMasteredCard = useHandbookStore((s) => s.toggleMasteredCard);

  const [activeTab, setActiveTab] = useState<"storm" | "dod" | "cards">("storm");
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
  const [moduleFilter, setModuleFilter] = useState<ModuleFilter>("ALL");
  const [cardIdx, setCardIdx] = useState(0);
  const [showAns, setShowAns] = useState(false);

  useEffect(() => {
    if (!simPreset || simPreset.chapterId !== "m6") return;
    if (simPreset.presetId === "perfect-storm") {
      setActiveTab("storm");
      setBatchFlood(true);
      setPiiAttack(true);
      setPrimaryBlackhole(true);
      setKvSurge(true);
    } else if (simPreset.presetId === "dod-check") {
      setActiveTab("dod");
      setAutoFails({});
    }
  }, [simPreset]);

  const filteredCards = useMemo(
    () =>
      moduleFilter === "ALL"
        ? INTERVIEW_CARDS
        : INTERVIEW_CARDS.filter((c) => c.module === moduleFilter),
    [moduleFilter],
  );

  const safeIdx = cardIdx % filteredCards.length;
  const card = filteredCards[safeIdx] ?? INTERVIEW_CARDS[0];
  const masteredCount = INTERVIEW_CARDS.filter((c) => !!masteredCards[c.id]).length;
  const isCardMastered = !!masteredCards[card.id];

  const sim = simulateSiamShield({ batchFlood, piiAttack, primaryBlackhole, kvSurge });
  const dod = computeDodScore(dodLevels, autoFails);

  return (
    <div className="space-y-4">
      {/* 1. Persistent Top Summary Strip */}
      <MetricStrip data-testid="m6-storm-telemetry" className="grid-cols-2 sm:grid-cols-3">
        <MetricCell
          label="Steady-State TTFT"
          value={`${sim.steadyStateTtftMs.toFixed(1)} ms`}
          sublabel="< 800 ms steady"
          tone="emerald"
        />
        <MetricCell label="PII Leaks" value={`${sim.piiLeaks} Leaks`} tone="emerald" />
        <MetricCell
          label="Batch 429 Shed"
          value={`${sim.batchShed429} / ${sim.batchAccepted + sim.batchShed429}`}
          tone="amber"
        />
        <MetricCell label="KEDA Replicas" value={`${sim.desiredReplicas} pods`} tone="cyan" />
        <MetricCell
          label="5-DoD Score"
          value={
            <span data-testid="m6-dod-verdict">
              {dod.total}/100 · {dod.label}
            </span>
          }
          tone={dod.passed ? "emerald" : "rose"}
          className="col-span-2 sm:col-span-2"
        />
      </MetricStrip>

      {/* 2. Three Internal Sub-Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "storm" | "dod" | "cards")}
        className="space-y-3"
      >
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger
            value="storm"
            data-testid="m6-tab-storm"
            className="min-h-10 text-xs sm:min-h-8"
          >
            Perfect Storm
          </TabsTrigger>
          <TabsTrigger
            value="dod"
            data-testid="m6-tab-dod"
            className="min-h-10 text-xs sm:min-h-8"
          >
            5-DoD Rubric
          </TabsTrigger>
          <TabsTrigger
            value="cards"
            data-testid="m6-tab-cards"
            className="min-h-10 text-xs sm:min-h-8"
          >
            {INTERVIEW_CARDS.length} Flashcards
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Perfect Storm Mission Control */}
        <TabsContent value="storm" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--tone-cyan)]">
              SiamShield AI — Perfect Storm Mission Control
            </h3>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              data-testid="m6-perfect-storm"
              onClick={() => {
                setBatchFlood(true);
                setPiiAttack(true);
                setPrimaryBlackhole(true);
                setKvSurge(true);
              }}
              className="min-h-10 text-xs font-bold sm:min-h-8 sm:h-8"
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              Trigger Perfect Storm
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
              <label htmlFor="m6-batch-flood" className="cursor-pointer font-medium text-foreground">
                Batch Flood (15 reqs)
              </label>
              <Switch id="m6-batch-flood" checked={batchFlood} onCheckedChange={setBatchFlood} />
            </div>
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
              <label htmlFor="m6-pii-attack" className="cursor-pointer font-medium text-foreground">
                PDPA PII Attack
              </label>
              <Switch id="m6-pii-attack" checked={piiAttack} onCheckedChange={setPiiAttack} />
            </div>
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
              <label htmlFor="m6-primary-blackhole" className="cursor-pointer font-medium text-foreground">
                Primary Blackhole
              </label>
              <Switch
                id="m6-primary-blackhole"
                checked={primaryBlackhole}
                onCheckedChange={setPrimaryBlackhole}
              />
            </div>
            <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2">
              <label htmlFor="m6-kv-surge" className="cursor-pointer font-medium text-foreground">
                KV-Cache Surge &gt;91%
              </label>
              <Switch id="m6-kv-surge" checked={kvSurge} onCheckedChange={setKvSurge} />
            </div>
          </div>

          <div className="space-y-1 rounded-[var(--radius-control)] border border-border bg-[var(--code-bg)] p-3 font-mono text-xs leading-relaxed break-words text-muted-foreground">
            <div>
              Backend: <b className="text-foreground">{sim.routedBackend}</b>
            </div>
            <div>
              Masked: <span className="text-foreground">{sim.maskedPrompt}</span>
            </div>
          </div>

          <StatusBanner
            tone={sim.transientFailoverTtftRangeMs ? "amber" : "cyan"}
            data-testid="m6-failover-split"
            className="font-mono text-[11px] leading-relaxed tabular-nums"
          >
            {sim.transientFailoverTtftRangeMs
              ? `Rule 10 Failover Split: Transient Failover TTFT ~3.1–3.6s (3.0s stream_timeout + secondary prefill) vs Post-Failover Steady-State ${sim.steadyStateTtftMs.toFixed(1)} ms (ITL ${sim.realtimeItlMs} ms)`
              : `Rule 10 Baseline: Steady-State TTFT ${sim.steadyStateTtftMs.toFixed(1)} ms (ITL ${sim.realtimeItlMs} ms) · Transient failover (~3.1–3.6s) เกิดเฉพาะคำขอที่กระทบ Primary Blackhole`}
          </StatusBanner>

          <MetricStrip data-testid="m6-tstep-physics" className="grid-cols-1 sm:grid-cols-2">
            <MetricCell
              label="T_step(2048) L4 121 TFLOPS"
              value={`~${sim.chunkedPrefillStepMs.chunk2048[0]}–${sim.chunkedPrefillStepMs.chunk2048[1]} ms`}
              sublabel="Mixed Batch อาจทำ ITL spike (>30ms)"
              tone="amber"
            />
            <MetricCell
              label="T_step(256) Shared-Pool"
              value={`~${sim.chunkedPrefillStepMs.chunk256[0]}–${sim.chunkedPrefillStepMs.chunk256[1]} ms`}
              sublabel="คุม ITL p95 < 30 ms (หรือแยก Dedicated PD)"
              tone="emerald"
            />
          </MetricStrip>
        </TabsContent>

        {/* Tab 2: 5-DoD Self-Grader */}
        <TabsContent value="dod" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-foreground">5-DoD Capstone Rubric (Pass ≥ 85)</h3>
          </div>

          <div className="space-y-2">
            {DOD_ITEMS.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 text-xs">
                <label htmlFor={`m6-dod-${item.id}`} className="min-w-0 flex-1 text-muted-foreground">
                  <span className="font-mono font-semibold text-foreground">{item.code}:</span>{" "}
                  {item.title}
                </label>
                <div className="w-36 shrink-0">
                  <Select
                    id={`m6-dod-${item.id}`}
                    value={dodLevels[item.id] ?? "strong"}
                    onChange={(e) => setDodLevels((s) => ({ ...s, [item.id]: e.target.value }))}
                    className="font-mono tabular-nums"
                  >
                    {item.levels.map((l) => (
                      <option key={l.key} value={l.key}>
                        {l.key} ({l.pts})
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2 border-t border-border pt-3 text-xs">
            <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--tone-rose)]">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Mandatory Auto-Fail Triggers
            </div>
            <div className="space-y-1.5">
              {AUTO_FAIL_ITEMS.map((af) => (
                <div
                  key={af.id}
                  className="flex min-h-[40px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/50 px-3 py-2"
                >
                  <label htmlFor={`m6-switch-${af.id}`} className="cursor-pointer text-foreground">
                    {af.label}
                  </label>
                  <Switch
                    id={`m6-switch-${af.id}`}
                    data-testid={`m6-${af.id}`}
                    checked={!!autoFails[af.id]}
                    onCheckedChange={(checked) => setAutoFails((s) => ({ ...s, [af.id]: checked }))}
                  />
                </div>
              ))}
            </div>
          </div>
        </TabsContent>

        {/* Tab 3: 29 Interview Defense Flashcards */}
        <TabsContent value="cards" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 data-testid="m6-cards-header" className="text-xs font-bold text-foreground">
                Interview Defense ({card.module} · {safeIdx + 1}/{filteredCards.length})
              </h3>
              <Badge
                tone="emerald"
                data-testid="m6-mastered-count"
                className="font-mono text-[10px] font-bold tabular-nums"
              >
                {masteredCount}/{INTERVIEW_CARDS.length} Mastered
              </Badge>
            </div>
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setShowAns(false);
                  setCardIdx((i) => (i - 1 + filteredCards.length) % filteredCards.length);
                }}
                className="min-h-10 text-xs sm:min-h-8 sm:h-8"
              >
                Prev
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setShowAns(false);
                  setCardIdx((i) => (i + 1) % filteredCards.length);
                }}
                className="min-h-10 text-xs sm:min-h-8 sm:h-8"
              >
                Next
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {MODULE_FILTERS.map((mod) => (
              <Button
                key={mod}
                type="button"
                size="sm"
                variant={moduleFilter === mod ? "default" : "outline"}
                data-testid={`m6-filter-${mod.toLowerCase()}`}
                onClick={() => {
                  setModuleFilter(mod);
                  setCardIdx(0);
                  setShowAns(false);
                }}
                className="min-h-10 px-2.5 text-xs sm:min-h-7 sm:h-7"
              >
                {mod === "ALL" ? `All (${INTERVIEW_CARDS.length})` : mod}
              </Button>
            ))}
          </div>

          <motion.div
            key={card.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="space-y-3 rounded-[var(--radius-container)] border border-border bg-secondary/30 p-3.5 text-xs"
          >
            <p className="font-semibold leading-relaxed text-foreground">{card.q}</p>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-expanded={showAns}
                onClick={() => setShowAns((s) => !s)}
                className="min-h-10 text-xs font-semibold sm:min-h-8 sm:h-8"
              >
                {showAns ? "ซ่อนเฉลย" : "เปิดดูเฉลย Strong Mid-Level"}
              </Button>

              <Button
                type="button"
                size="sm"
                variant={isCardMastered ? "secondary" : "outline"}
                data-testid="m6-toggle-mastered"
                onClick={() => toggleMasteredCard(card.id)}
                className="min-h-10 text-xs sm:min-h-8 sm:h-8"
              >
                <CheckCircle2
                  className={`h-3.5 w-3.5 ${isCardMastered ? "text-[var(--tone-emerald)]" : ""}`}
                  aria-hidden="true"
                />
                {isCardMastered ? "Mastered" : "Mark Mastered"}
              </Button>
            </div>

            <AnimatePresence initial={false}>
              {showAns && (
                <motion.div
                  key="card-answer"
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                >
                  <StatusBanner tone="emerald" className="font-medium">
                    {card.a}
                  </StatusBanner>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
