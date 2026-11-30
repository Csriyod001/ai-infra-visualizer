import type { Edge, Node } from "@xyflow/react";

export type TracePlane = "data" | "control" | "security" | "telemetry";

export type PacketStatus =
  | "ok"
  | "cached"
  | "shed_429"
  | "dropped"
  | "failover"
  | "error"
  | "scaling";

export type NodeHealth = "healthy" | "degraded" | "critical" | "scaling";

export type NodeTone = "cyan" | "emerald" | "amber" | "rose";

export interface NodeMetricsPatch {
  kvPct?: number;
  queueDepth?: number;
  health?: NodeHealth;
  latencyMs?: number;
  badgeText?: string;
  active?: boolean;
}

export interface TopoNodeMeta extends Record<string, unknown> {
  label: string;
  port?: string;
  role: string;
  guardrail: string;
  tone: NodeTone;
  metrics?: NodeMetricsPatch;
  specs?: Record<string, string>;
  isDynamic?: boolean;
}

export interface PrefixHashBlock {
  index: number;
  label: string;
  textPreview: string;
  baselineHash: string;
  currentHash: string;
  hit: boolean;
}

export interface TraceSandboxConfig {
  // M0
  vllmCpu15bPods?: number;
  mockVllmPods?: number;
  // M1
  arrivalRate?: number;
  bounded?: boolean;
  hfHomeWritable?: boolean;
  // M2
  enforceEager?: boolean;
  numReplicas?: number;
  maxSurge?: 0 | 1;
  // M3
  injectTimestamp?: boolean;
  enableApc?: boolean;
  activeSeqs?: number;
  // M5
  waitingQueue?: number;
  kvUsagePct?: number;
}

export interface PduDiff {
  protocol?: string;
  method?: string;
  path?: string;
  before: Record<string, unknown> | string;
  after: Record<string, unknown> | string;
  changedKeys?: string[];
  summary?: string;
}

export interface SpawnNodeSpec {
  id: string;
  x: number;
  y: number;
  data: TopoNodeMeta;
}

export interface SpawnEdgeSpec {
  id: string;
  source: string;
  target: string;
  dashed?: boolean;
  type?: string;
}

export interface GraphPatch {
  nodeMetrics?: Record<string, NodeMetricsPatch>;
  spawnNodes?: SpawnNodeSpec[];
  removeNodeIds?: string[];
  spawnEdges?: SpawnEdgeSpec[];
  removeEdgeIds?: string[];
}

export interface CodeRef {
  file: string;
  symbol?: string;
  lineHint?: string;
}

export interface TraceEvent {
  step: number;
  tMs: number;
  plane: TracePlane;
  packetId: string;
  label: string;
  fromNode: string;
  toNode: string;
  status: PacketStatus;
  pdu?: PduDiff;
  graphPatch?: GraphPatch;
  codeRef?: CodeRef;
  narrationTh: string;
}

export interface SimulationSession {
  sessionId: string;
  chapterId: string;
  scenarioId: string;
  scenarioTitle: string;
  scenarioSubtitle: string;
  modeNote?: string;
  prefixHashChain?: PrefixHashBlock[];
  events: TraceEvent[];
}

export interface TraceScenarioMeta {
  id: string;
  label: string;
  description: string;
  chapterId: string;
}

export interface MaterializedGraphState {
  nodes: Node<TopoNodeMeta>[];
  edges: Edge[];
  activeEvent: TraceEvent | null;
  activeNodeIds: Set<string>;
}

/**
 * Deterministically folds `events[0..stepIndex]` onto a base topology so
 * Step Forward, Step Back, Scrubber seek, and Reset are 100% idempotent.
 */
export function materializeGraphStateAtStep(
  baseNodes: Node<TopoNodeMeta>[],
  baseEdges: Edge[],
  events: TraceEvent[],
  stepIndex: number,
): MaterializedGraphState {
  const nodeMap = new Map<string, Node<TopoNodeMeta>>();
  for (const n of baseNodes) {
    nodeMap.set(n.id, {
      ...n,
      data: {
        ...n.data,
        metrics: n.data.metrics ? { ...n.data.metrics } : undefined,
      },
    });
  }

  const edgeMap = new Map<string, Edge>();
  for (const e of baseEdges) {
    edgeMap.set(e.id, { ...e });
  }

  if (events.length === 0) {
    return {
      nodes: Array.from(nodeMap.values()),
      edges: Array.from(edgeMap.values()),
      activeEvent: null,
      activeNodeIds: new Set<string>(),
    };
  }

  const clampedStep = Math.max(0, Math.min(events.length - 1, Math.trunc(stepIndex)));
  const activeEvent = events[clampedStep] ?? null;

  for (let i = 0; i <= clampedStep; i++) {
    const patch = events[i]?.graphPatch;
    if (!patch) continue;

    if (patch.spawnNodes) {
      for (const spec of patch.spawnNodes) {
        nodeMap.set(spec.id, {
          id: spec.id,
          type: "topo",
          position: { x: spec.x, y: spec.y },
          data: {
            ...spec.data,
            isDynamic: true,
            metrics: spec.data.metrics ? { ...spec.data.metrics } : undefined,
          },
        });
      }
    }

    if (patch.removeNodeIds) {
      for (const id of patch.removeNodeIds) {
        nodeMap.delete(id);
      }
    }

    if (patch.nodeMetrics) {
      for (const [id, metricsPatch] of Object.entries(patch.nodeMetrics)) {
        const existing = nodeMap.get(id);
        if (!existing) continue;
        nodeMap.set(id, {
          ...existing,
          data: {
            ...existing.data,
            metrics: {
              ...(existing.data.metrics ?? {}),
              ...metricsPatch,
            },
          },
        });
      }
    }

    if (patch.spawnEdges) {
      for (const spec of patch.spawnEdges) {
        edgeMap.set(spec.id, {
          id: spec.id,
          source: spec.source,
          target: spec.target,
          type: spec.type ?? "packet",
          style: spec.dashed ? { strokeDasharray: "5 4" } : undefined,
          data: { dashed: !!spec.dashed },
        });
      }
    }

    if (patch.removeEdgeIds) {
      for (const id of patch.removeEdgeIds) {
        edgeMap.delete(id);
      }
    }
  }

  const activeNodeIds = new Set<string>();
  if (activeEvent) {
    activeNodeIds.add(activeEvent.fromNode);
    activeNodeIds.add(activeEvent.toNode);
  }

  for (const [id, node] of nodeMap.entries()) {
    const isActive = activeNodeIds.has(id);
    if (isActive || node.data.metrics?.active !== undefined) {
      nodeMap.set(id, {
        ...node,
        data: {
          ...node.data,
          metrics: {
            ...(node.data.metrics ?? {}),
            active: isActive,
          },
        },
      });
    }
  }

  return {
    nodes: Array.from(nodeMap.values()),
    edges: Array.from(edgeMap.values()),
    activeEvent,
    activeNodeIds,
  };
}
