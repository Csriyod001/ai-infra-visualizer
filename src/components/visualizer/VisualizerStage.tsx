import { lazy, Suspense, useEffect, useState } from "react";
import { Activity, Cpu, Layers, Network, Play, Plug, Radio, Sparkles, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { StatusBanner } from "@/components/ui/status-banner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getChapterMetaById } from "@/lib/chapterLoader";
import { getSectionPresetSuggestion, getTraceScenarioForPreset } from "@/lib/sectionPresets";
import { useHandbookStore } from "@/store/useHandbookStore";
import { useSimulationStore, type WorkbenchMode } from "@/store/useSimulationStore";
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
const M7ClusterTrainingSim = lazy(() =>
  import("@/components/simulators/M7ClusterTrainingSim").then((m) => ({
    default: m.M7ClusterTrainingSim,
  })),
);
const TopologyCanvas = lazy(() => import("./TopologyCanvas"));

function StageSkeleton({ label }: { label: string }) {
  return (
    <div className="rounded-[var(--radius-container)] border border-border bg-secondary/40 py-8 text-center text-xs text-muted-foreground">
      {label}
    </div>
  );
}

function renderModuleSimulator(id: string, isActive: boolean) {
  switch (id) {
    case "m0":
      return <M0RamBudgetSim />;
    case "m1":
      return <M1BoundedQueueSim isActive={isActive} />;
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
    case "m7":
      return <M7ClusterTrainingSim />;
    default:
      return <M0RamBudgetSim />;
  }
}

export function VisualizerStage() {
  const activeChapterId = useHandbookStore((s) => s.activeChapterId);
  const activeSectionId = useHandbookStore((s) => s.activeSectionId);
  const simPreset = useHandbookStore((s) => s.simPreset);
  const applySimPreset = useHandbookStore((s) => s.applySimPreset);
  const setBridgeOpen = useHandbookStore((s) => s.setBridgeOpen);
  const setChapterScenario = useSimulationStore((s) => s.setChapterScenario);
  const startChapterScenario = useSimulationStore((s) => s.startChapterScenario);
  const workbenchMode = useSimulationStore((s) => s.workbenchMode);
  const setWorkbenchMode = useSimulationStore((s) => s.setWorkbenchMode);

  useEffect(() => {
    if (!simPreset) return;
    const scenarioId = getTraceScenarioForPreset(simPreset.chapterId, simPreset.presetId);
    if (scenarioId) {
      setChapterScenario(simPreset.chapterId, scenarioId);
    }
  }, [simPreset, setChapterScenario]);

  const chapter = getChapterMetaById(activeChapterId);
  const topo = MODULE_TOPOLOGIES[chapter.id] ?? MODULE_TOPOLOGIES.m0;
  const presetSuggestion = getSectionPresetSuggestion(chapter.id, activeSectionId);

  const [stageTab, setStageTab] = useState<"simulator" | "topology">("simulator");

  return (
    <section
      aria-label="Interactive Simulator and Topology Stage"
      className="flex h-full w-full flex-col overflow-y-auto bg-card"
    >
      {/* Unified Stage Header */}
      <div className="shrink-0 space-y-2.5 border-b border-border bg-card px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="cyan" className="font-mono font-bold">
              {chapter.code} · {chapter.weeks}
            </Badge>
            <Badge tone="emerald" className="font-semibold">
              {chapter.gate}
            </Badge>
            <Badge
              tone="amber"
              data-testid="guardrail-10-badge"
              title="SPEC Guardrail #10: ตัวเลขจำลอง Mock/Local ไม่ใช่ Production Cloud GPU SLA"
              className="font-mono text-[10px]"
            >
              SIM/MOCK ≠ PROD GPU SLA
            </Badge>
          </div>
          <Badge
            tone="neutral"
            data-testid="synced-section-badge"
            title={activeSectionId ?? "overview"}
            className="min-w-0 max-w-full shrink font-mono text-[11px]"
          >
            <Layers className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{activeSectionId ?? "overview"}</span>
          </Badge>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-foreground">{chapter.simulatorName}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{chapter.simulatorGoal}</p>
          </div>

          <Tabs
            value={stageTab}
            onValueChange={(v) => setStageTab(v as "simulator" | "topology")}
            className="w-full shrink-0 sm:w-auto"
          >
            <TabsList className="w-full sm:w-auto">
              <TabsTrigger
                value="simulator"
                data-testid="stage-tab-simulator"
                className="min-h-10 gap-1.5 px-3 text-xs sm:min-h-8"
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                Simulator
              </TabsTrigger>
              <TabsTrigger
                value="topology"
                data-testid="stage-tab-topology"
                className="min-h-10 gap-1.5 px-3 text-xs sm:min-h-8"
              >
                <Network className="h-3.5 w-3.5" aria-hidden="true" />
                Topology
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Workbench Execution Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Workbench Mode
          </span>
          <Tabs
            value={workbenchMode}
            onValueChange={(v) => {
              const mode = v as WorkbenchMode;
              setWorkbenchMode(mode);
              if (mode !== "offline") {
                setStageTab("topology");
              }
            }}
            className="w-full sm:w-auto"
          >
            <TabsList className="grid w-full grid-cols-3 sm:inline-flex sm:w-auto">
              <TabsTrigger
                value="offline"
                data-testid="workbench-mode-offline"
                title="Offline Sim"
                className="min-h-10 gap-1 px-2 text-[11px] sm:min-h-8 sm:px-2.5"
              >
                <Activity className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Offline</span>
                <span className="hidden sm:inline">Offline Sim</span>
              </TabsTrigger>
              <TabsTrigger
                value="python-bridge"
                data-testid="workbench-mode-python-bridge"
                title="Run Python Lab"
                className="min-h-10 gap-1 px-2 text-[11px] sm:min-h-8 sm:px-2.5"
              >
                <Cpu className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Python Lab</span>
                <span className="hidden sm:inline">Run Python Lab</span>
              </TabsTrigger>
              <TabsTrigger
                value="live-tap"
                data-testid="workbench-mode-live-tap"
                title="Live Cluster Tap"
                className="min-h-10 gap-1 px-2 text-[11px] sm:min-h-8 sm:px-2.5"
              >
                <Radio className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Live Tap</span>
                <span className="hidden sm:inline">Live Cluster Tap</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {presetSuggestion && (
          <StatusBanner
            tone="cyan"
            icon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
            className="items-center"
          >
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 text-foreground">
                <b className="text-[var(--tone-cyan)]">Section Preset:</b> {presetSuggestion.description}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="apply-section-preset"
                  onClick={() => {
                    setStageTab("simulator");
                    applySimPreset(chapter.id, presetSuggestion.presetId);
                  }}
                  className="h-10 shrink-0 px-2.5 text-xs font-semibold sm:h-7"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Apply: {presetSuggestion.label}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  data-testid="play-section-trace"
                  onClick={() => {
                    applySimPreset(chapter.id, presetSuggestion.presetId);
                    startChapterScenario(chapter.id, presetSuggestion.traceScenarioId);
                    setStageTab("topology");
                  }}
                  className="h-10 shrink-0 px-2.5 text-xs font-semibold sm:h-7"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Play Trace
                </Button>
              </div>
            </div>
          </StatusBanner>
        )}
      </div>

      {/* Stage Body */}
      <div className="flex-1 px-4 py-4">
        <div
          hidden={stageTab !== "simulator"}
          className={stageTab === "simulator" ? undefined : "hidden"}
          data-testid="stage-simulator-panel"
        >
          <Suspense fallback={<StageSkeleton label={`Loading ${chapter.code} Simulator…`} />}>
            {renderModuleSimulator(chapter.id, stageTab === "simulator")}
          </Suspense>
        </div>
        {stageTab === "topology" && (
          <Suspense fallback={<StageSkeleton label={`Loading ${chapter.code} Interactive Topology…`} />}>
            <TopologyCanvas chapterId={chapter.id} chapterCode={chapter.code} topo={topo} />
          </Suspense>
        )}
      </div>

      {/* Lab Verification Footer Band */}
      <div className="shrink-0 space-y-2 border-t border-border bg-secondary/30 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Terminal className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Lab Verification ({chapter.labDir})
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setBridgeOpen(true)}
              className="h-10 px-2.5 text-xs sm:h-7"
            >
              <Plug className="h-3.5 w-3.5" aria-hidden="true" />
              Run in Bridge
            </Button>
            <CopyButton
              text={chapter.verifyCmd}
              size="sm"
              variant="outline"
              className="h-10 px-2.5 text-xs sm:h-7"
            />
          </div>
        </div>
        <pre className="overflow-x-auto rounded-[var(--radius-control)] border border-border bg-[var(--code-bg)] px-3 py-2 font-mono text-xs text-foreground">
          <code>{chapter.verifyCmd}</code>
        </pre>
      </div>
    </section>
  );
}
