import { lazy, Suspense, useState } from "react";
import { Activity, Check, Copy, Layers, Network, Plug, Sparkles, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getChapterMetaById } from "@/lib/chapterLoader";
import { getSectionPresetSuggestion } from "@/lib/sectionPresets";
import { useHandbookStore } from "@/store/useHandbookStore";
import { MODULE_TOPOLOGIES } from "./moduleTopologies";

const M0RamBudgetSim = lazy(() =>
  import("@/components/simulators/M0RamBudgetSim").then((m) => ({ default: m.M0RamBudgetSim })),
);
const M1BoundedQueueSim = lazy(() =>
  import("@/components/simulators/M1BoundedQueueSim").then((m) => ({ default: m.M1BoundedQueueSim })),
);
const M2GpuLifecycleSim = lazy(() =>
  import("@/components/simulators/M2GpuLifecycleSim").then((m) => ({ default: m.M2GpuLifecycleSim })),
);
const M3PagedAttentionSim = lazy(() =>
  import("@/components/simulators/M3PagedAttentionSim").then((m) => ({ default: m.M3PagedAttentionSim })),
);
const M4GatewaySim = lazy(() =>
  import("@/components/simulators/M4GatewaySim").then((m) => ({ default: m.M4GatewaySim })),
);
const M5ObservabilitySim = lazy(() =>
  import("@/components/simulators/M5ObservabilitySim").then((m) => ({ default: m.M5ObservabilitySim })),
);
const M6SiamShieldSim = lazy(() =>
  import("@/components/simulators/M6SiamShieldSim").then((m) => ({ default: m.M6SiamShieldSim })),
);
const TopologyCanvas = lazy(() => import("./TopologyCanvas"));

function StageSkeleton({ label }: { label: string }) {
  return (
    <Card className="py-8">
      <CardContent className="text-center text-xs text-muted-foreground">{label}</CardContent>
    </Card>
  );
}

function renderModuleSimulator(id: string) {
  switch (id) {
    case "m0":
      return <M0RamBudgetSim />;
    case "m1":
      return <M1BoundedQueueSim />;
    case "m2":
      return <M2GpuLifecycleSim />;
    case "m3":
      return <M3PagedAttentionSim />;
    case "m4":
      return <M4GatewaySim />;
    case "m5":
      return <M5ObservabilitySim />;
    case "m6":
      return <M6SiamShieldSim />;
    default:
      return <M0RamBudgetSim />;
  }
}

export function VisualizerStage() {
  const activeChapterId = useHandbookStore((s) => s.activeChapterId);
  const activeSectionId = useHandbookStore((s) => s.activeSectionId);
  const applySimPreset = useHandbookStore((s) => s.applySimPreset);
  const setBridgeOpen = useHandbookStore((s) => s.setBridgeOpen);

  const chapter = getChapterMetaById(activeChapterId);
  const topo = MODULE_TOPOLOGIES[chapter.id] ?? MODULE_TOPOLOGIES.m0;
  const presetSuggestion = getSectionPresetSuggestion(chapter.id, activeSectionId);

  const [stageTab, setStageTab] = useState<"simulator" | "topology">("simulator");
  const [copied, setCopied] = useState(false);

  const handleCopyVerify = async () => {
    try {
      await navigator.clipboard.writeText(chapter.verifyCmd);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <section
      aria-label="Interactive Simulator and Topology Stage"
      className="flex h-full w-full flex-col space-y-4 overflow-y-auto bg-background p-4"
    >
      {/* Module Telemetry Header */}
      <Card className="gap-3 py-4">
        <CardHeader className="px-4 py-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant="outline"
                className="border-[var(--tone-cyan-border)] bg-[var(--tone-cyan-bg)] text-[var(--tone-cyan)] font-bold"
              >
                {chapter.code} · {chapter.weeks}
              </Badge>
              <Badge
                variant="outline"
                className="border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)] font-semibold"
              >
                {chapter.gate}
              </Badge>
            </div>
            <Badge
              variant="secondary"
              data-testid="synced-section-badge"
              className="max-w-full truncate font-mono text-[11px] text-muted-foreground"
            >
              <Layers className="h-3 w-3 text-primary" aria-hidden="true" />
              {activeSectionId ?? "overview"}
            </Badge>
          </div>
          {presetSuggestion && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--tone-cyan-border)] bg-[var(--tone-cyan-bg)] px-2.5 py-1.5 text-[11px]">
              <span className="text-foreground">
                <b className="text-[var(--tone-cyan)]">Section Preset:</b> {presetSuggestion.description}
              </span>
              <Button
                type="button"
                size="xs"
                variant="outline"
                data-testid="apply-section-preset"
                onClick={() => {
                  setStageTab("simulator");
                  applySimPreset(chapter.id, presetSuggestion.presetId);
                }}
                className="h-6 border-[var(--tone-cyan-border)] bg-card px-2 text-[10px] font-semibold text-[var(--tone-cyan)]"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Apply: {presetSuggestion.label}
              </Button>
            </div>
          )}
        </CardHeader>

        <CardContent className="flex flex-col gap-3 px-4 py-0 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <CardTitle className="text-sm font-bold text-foreground">{chapter.simulatorName}</CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">{chapter.simulatorGoal}</p>
          </div>

          <Tabs
            value={stageTab}
            onValueChange={(v) => setStageTab(v as "simulator" | "topology")}
            className="shrink-0"
          >
            <TabsList className="h-8">
              <TabsTrigger
                value="simulator"
                data-testid="stage-tab-simulator"
                className="h-7 gap-1.5 px-2.5 text-xs font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                Simulator
              </TabsTrigger>
              <TabsTrigger
                value="topology"
                data-testid="stage-tab-topology"
                className="h-7 gap-1.5 px-2.5 text-xs font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Network className="h-3.5 w-3.5" aria-hidden="true" />
                Topology
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </CardContent>
      </Card>

      {stageTab === "simulator" ? (
        <Suspense fallback={<StageSkeleton label={`Loading ${chapter.code} Simulator...`} />}>
          {renderModuleSimulator(chapter.id)}
        </Suspense>
      ) : (
        <Suspense fallback={<StageSkeleton label={`Loading ${chapter.code} Interactive Topology...`} />}>
          <TopologyCanvas chapterId={chapter.id} chapterCode={chapter.code} topo={topo} />
        </Suspense>
      )}

      {/* Canonical Verify Command */}
      <Card className="gap-2 py-3.5">
        <CardHeader className="flex flex-row items-center justify-between px-4 py-0">
          <CardTitle className="inline-flex items-center gap-1.5 text-xs font-semibold">
            <Terminal className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Lab Verification ({chapter.labDir})
          </CardTitle>
          <div className="flex items-center gap-1.5">
            <Button type="button" variant="outline" size="xs" onClick={() => setBridgeOpen(true)}>
              <Plug className="h-3.5 w-3.5" aria-hidden="true" />
              Run in Bridge
            </Button>
            <Button type="button" variant="outline" size="xs" onClick={handleCopyVerify}>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[var(--tone-emerald)]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="px-4 py-0">
          <pre className="overflow-x-auto rounded-lg border border-border bg-[var(--code-bg)] p-2.5 font-mono text-xs text-foreground">
            <code>{chapter.verifyCmd}</code>
          </pre>
        </CardContent>
      </Card>
    </section>
  );
}
