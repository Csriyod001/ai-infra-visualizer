import ch00 from "../../../handbook/chapters/00-onboarding-and-setup.md?raw";
import ch01 from "../../../handbook/chapters/01-foundations-containers-iac.md?raw";
import ch02 from "../../../handbook/chapters/02-kubernetes-gpu-orchestration.md?raw";
import ch03 from "../../../handbook/chapters/03-vllm-serving-optimization.md?raw";
import ch04 from "../../../handbook/chapters/04-ai-gateway-governance.md?raw";
import ch05 from "../../../handbook/chapters/05-observability-autoscaling-sre.md?raw";
import ch06 from "../../../handbook/chapters/06-capstone-siamshield-ai.md?raw";

/** Canonical constants from handbook/SPEC_AND_STYLE_GUIDE.md (read-only SSOT). */
export const CANON = {
  CLUSTER_NAME: "ai-platform-local",
  K8S_NAMESPACE: "ai-platform",
  HF_HOME: "/cache/huggingface",
  MODEL_CACHE_PVC: "hf-model-cache-pvc",
  PORTS: { vllm: 8000, litellm: 4000, redis: 6379, postgres: 5432, prometheus: 9090, grafana: 3000, dcgm: 9400 },
} as const;

export interface ChapterEntry {
  id: string;
  code: string;
  file: string;
  content: string;
}

export const CHAPTER_REGISTRY: ChapterEntry[] = [
  { id: "m0", code: "M0", file: "chapters/00-onboarding-and-setup.md", content: ch00 },
  { id: "m1", code: "M1", file: "chapters/01-foundations-containers-iac.md", content: ch01 },
  { id: "m2", code: "M2", file: "chapters/02-kubernetes-gpu-orchestration.md", content: ch02 },
  { id: "m3", code: "M3", file: "chapters/03-vllm-serving-optimization.md", content: ch03 },
  { id: "m4", code: "M4", file: "chapters/04-ai-gateway-governance.md", content: ch04 },
  { id: "m5", code: "M5", file: "chapters/05-observability-autoscaling-sre.md", content: ch05 },
  { id: "m6", code: "M6", file: "chapters/06-capstone-siamshield-ai.md", content: ch06 },
];

export const countLines = (s: string) => s.split("\n").length;
