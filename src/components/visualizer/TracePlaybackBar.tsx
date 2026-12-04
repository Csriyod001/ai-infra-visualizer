import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { TracePlane, TraceScenarioMeta } from "@/engine/traceSchema";
import type { PlaybackSpeed } from "@/store/useSimulationStore";

const PLANES: { id: TracePlane; label: string }[] = [
  { id: "data", label: "Data" },
  { id: "control", label: "Control" },
  { id: "security", label: "Security" },
  { id: "telemetry", label: "Telemetry" },
];

const SPEEDS: PlaybackSpeed[] = [0.5, 1, 2];

interface TracePlaybackBarProps {
  scenarios: TraceScenarioMeta[];
  scenarioId: string;
  onScenarioChange: (scenarioId: string) => void;
  currentStep: number;
  totalSteps: number;
  currentTimeMs: number;
  isPlaying: boolean;
  speed: PlaybackSpeed;
  visiblePlanes: Record<TracePlane, boolean>;
  onTogglePlay: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onReset: () => void;
  onSeek: (step: number) => void;
  onCycleSpeed: () => void;
  onTogglePlane: (plane: TracePlane) => void;
}

export function TracePlaybackBar({
  scenarios,
  scenarioId,
  onScenarioChange,
  currentStep,
  totalSteps,
  currentTimeMs,
  isPlaying,
  speed,
  visiblePlanes,
  onTogglePlay,
  onStepBack,
  onStepForward,
  onReset,
  onSeek,
  onCycleSpeed,
  onTogglePlane,
}: TracePlaybackBarProps) {
  const maxStep = Math.max(0, totalSteps - 1);

  return (
    <div
      data-testid="trace-playback-bar"
      className="space-y-2 border-b border-border bg-secondary/40 px-3 py-2.5"
    >
      {/* Row 1: Scenario selector + Transport buttons */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <Select
            aria-label="Trace scenario"
            data-testid="trace-scenario-select"
            value={scenarioId}
            onChange={(e) => onScenarioChange(e.target.value)}
            className="h-10 text-xs sm:h-8"
          >
            {scenarios.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant={isPlaying ? "secondary" : "default"}
            data-testid="trace-play-toggle"
            aria-label={isPlaying ? "Pause trace" : "Play trace"}
            onClick={onTogglePlay}
            className="h-10 gap-1 px-2.5 text-xs sm:h-8"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Play</span>
              </>
            )}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="trace-step-back"
            aria-label="Step back"
            disabled={currentStep <= 0}
            onClick={onStepBack}
            className="h-10 w-10 p-0 sm:h-8 sm:w-8"
          >
            <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="trace-step-forward"
            aria-label="Step forward"
            disabled={currentStep >= maxStep}
            onClick={onStepForward}
            className="h-10 w-10 p-0 sm:h-8 sm:w-8"
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="trace-speed"
            aria-label="Cycle playback speed"
            onClick={() => {
              const idx = SPEEDS.indexOf(speed);
              void idx;
              onCycleSpeed();
            }}
            className="h-10 px-2 font-mono text-xs tabular-nums sm:h-8"
          >
            {speed}×
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="trace-reset"
            aria-label="Reset trace"
            onClick={onReset}
            className="h-10 w-10 p-0 sm:h-8 sm:w-8"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Row 2: Scrubber + Step/Time Readout + Plane Filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <input
            type="range"
            aria-label="Trace timeline scrubber"
            data-testid="trace-scrubber"
            min={0}
            max={maxStep}
            step={1}
            value={currentStep}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="h-10 min-w-0 flex-1 cursor-pointer accent-primary sm:h-6"
          />
          <span
            data-testid="trace-step-counter"
            className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-foreground"
          >
            Step {currentStep + 1}/{Math.max(1, totalSteps)} · {currentTimeMs}ms
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Trace plane filters">
          {PLANES.map((p) => {
            const active = visiblePlanes[p.id];
            return (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant={active ? "secondary" : "ghost"}
                aria-pressed={active}
                data-testid={`plane-filter-${p.id}`}
                onClick={() => onTogglePlane(p.id)}
                className={`h-10 px-2.5 text-[11px] sm:h-7 sm:px-2 ${
                  active ? "border border-border-strong text-foreground" : "text-muted-foreground opacity-70"
                }`}
              >
                {p.label}
              </Button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
