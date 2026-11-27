export type MachineProfileId = "16gb" | "32gb-rtx4050" | "cloud-l4";

export interface MachineProfile {
  id: MachineProfileId;
  label: string;
  ramGb: number;
  vramGb: number;
  hourlyUsd: number;
}

export const MACHINE_PROFILES: Record<MachineProfileId, MachineProfile> = {
  "16gb": { id: "16gb", label: "Local 16GB (No GPU)", ramGb: 16, vramGb: 0, hourlyUsd: 0 },
  "32gb-rtx4050": { id: "32gb-rtx4050", label: "WSL2 32GB + RTX 4050 (6GB)", ramGb: 32, vramGb: 6, hourlyUsd: 0 },
  "cloud-l4": { id: "cloud-l4", label: "Cloud NVIDIA L4 (24GB)", ramGb: 32, vramGb: 24, hourlyUsd: 0.85 },
};

export interface RamBudgetInput {
  profile: MachineProfileId;
  includeStack: boolean;
  vllmCpu05bPods: number;
  vllmCpu15bPods: number;
  mockVllmPods: number;
}

export interface RamBudgetResult {
  osKindGb: number;
  stackGb: number;
  vllm05bGb: number;
  vllm15bGb: number;
  mockGb: number;
  totalRamGb: number;
  limitRamGb: number;
  headroomGb: number;
  status: "safe" | "tight" | "oom";
  warning: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

const nonNegInt = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0);

export function calculateRamBudget(input: RamBudgetInput): RamBudgetResult {
  const prof = MACHINE_PROFILES[input.profile] ?? MACHINE_PROFILES["16gb"];
  const osKindGb = 3.8;
  const stackGb = input.includeStack ? 2.4 : 0;
  const vllm05bGb = r2(nonNegInt(input.vllmCpu05bPods) * 2.4);
  const vllm15bGb = r2(nonNegInt(input.vllmCpu15bPods) * 9.5);
  const mockGb = r2(nonNegInt(input.mockVllmPods) * 0.08);
  const totalRamGb = r2(osKindGb + stackGb + vllm05bGb + vllm15bGb + mockGb);
  const headroomGb = r2(prof.ramGb - totalRamGb);

  let status: "safe" | "tight" | "oom" = "safe";
  let warning = "Safe: มี RAM เหลือเพียงพอ ไม่เกิด OOM Freeze";
  if (totalRamGb > prof.ramGb) {
    status = "oom";
    warning = `OOM Freeze! ใช้ RAM ${totalRamGb} GB เกินขีดจำกัด ${prof.ramGb} GB — ให้เปลี่ยนเป็น mock_vllm_server (<80MB/Pod) หรือรัน vllm-cpu 0.5B เพียง 1 Pod`;
  } else if (headroomGb < 2.5) {
    status = "tight";
    warning = "Tight Headroom (<2.5 GB): เสี่ยง WSL2 Swap/ค้างเมื่อเปิด Browser พร้อม Kind";
  }

  return {
    osKindGb,
    stackGb,
    vllm05bGb,
    vllm15bGb,
    mockGb,
    totalRamGb,
    limitRamGb: prof.ramGb,
    headroomGb,
    status,
    warning,
  };
}
