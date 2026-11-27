export interface QueueInput {
  arrivalRate: number;
  maxConcurrent: number;
  serviceSec: number;
  bounded: boolean;
}

export interface QueueMetrics {
  capacityRps: number;
  acceptedRps: number;
  shedRps: number;
  backlogPerSec: number;
  expectedLatencyMs: number;
}

export function computeQueueMetrics(input: QueueInput): QueueMetrics {
  const arrivalRate = Number.isFinite(input.arrivalRate) ? Math.max(0, input.arrivalRate) : 0;
  const maxConcurrent = Number.isFinite(input.maxConcurrent) ? Math.max(0, input.maxConcurrent) : 0;
  const serviceSec = Number.isFinite(input.serviceSec) ? Math.max(0.05, input.serviceSec) : 0.05;

  const capacityRps = Math.round((maxConcurrent / serviceSec) * 100) / 100;
  const acceptedRps = Math.round(Math.min(arrivalRate, capacityRps) * 100) / 100;
  const overflow = Math.max(0, arrivalRate - capacityRps);
  const shedRps = input.bounded ? Math.round(overflow * 100) / 100 : 0;
  const backlogPerSec = input.bounded ? 0 : Math.round(overflow * 100) / 100;
  const expectedLatencyMs = input.bounded
    ? Math.round(serviceSec * 1000)
    : Math.round((serviceSec + backlogPerSec * 0.625) * 1000);

  return { capacityRps, acceptedRps, shedRps, backlogPerSec, expectedLatencyMs };
}

export interface ProbeInput {
  hfHomeWritable: boolean;
  inFlight: number;
  maxConcurrent: number;
  eventLoopAlive: boolean;
}

export function computeProbes(input: ProbeInput): {
  healthz: 200 | 500;
  readyz: 200 | 503;
  reason: string;
} {
  const healthz = input.eventLoopAlive ? 200 : 500;
  const saturated = input.inFlight >= input.maxConcurrent;
  const ready = input.hfHomeWritable && !saturated;
  const readyz = ready ? 200 : 503;
  const reason = !input.hfHomeWritable
    ? "HF_HOME unwritable under readOnlyRootFilesystem"
    : saturated
      ? "queue_saturated (พักจาก EndpointSlice ชั่วคราว — /healthz ยังคง 200)"
      : "ok";
  return { healthz, readyz, reason };
}

export const COLD_START_COMPARISON = {
  bakedSec: 227.3,
  sharedPvcSec: 9.19,
  speedup: 24.7,
} as const;
