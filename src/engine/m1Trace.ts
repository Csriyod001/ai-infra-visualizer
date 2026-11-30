import { COLD_START_COMPARISON, computeProbes, computeQueueMetrics } from "./m1Queue";
import type { SimulationSession, TraceSandboxConfig, TraceScenarioMeta } from "./traceSchema";

const GUARDRAIL_10_M1 =
  "SPEC Guardrail #10: ตัวเลข Queue & Cold-Start 9.19s มาจาก Mock/Kind Local Benchmark — Production GPU Pod จาก PVC ใช้ ~35-75s";

export const M1_SCENARIOS: TraceScenarioMeta[] = [
  {
    id: "m1-bounded-429-vs-zombie",
    chapterId: "m1",
    label: "1. Bounded Semaphore 429 vs Zombie OOM",
    description: "ทราฟฟิก λ=50 req/s ชนความจุ μ=16 req/s: Bounded ตัด 429 (<2ms) เทียบ Unbounded ค้าง 21,750ms",
  },
  {
    id: "m1-normal-predict",
    chapterId: "m1",
    label: "2. Normal /v1/predict (UID 10001 + ReadOnly)",
    description: "คำขอปกติ λ=10 req/s ผ่าน Semaphore → FastAPI UID 10001 → อ่านโมเดลจาก HF_HOME",
  },
  {
    id: "m1-unmount-hf-home",
    chapterId: "m1",
    label: "3. Unmount HF_HOME (/readyz 503 vs /healthz 200)",
    description: "เมื่อ HF_HOME เขียนไม่ได้ภายใต้ readOnlyRootFilesystem: /readyz คืน 503 แต่ /healthz ยัง 200",
  },
  {
    id: "m1-dockerfile-uv-cache",
    chapterId: "m1",
    label: "4. Dockerfile.baseline vs uv Multi-Stage Cache",
    description: "เทียบ uv lockfile-first Cache Hit + UV_COMPILE_BYTECODE=1 กับ Dockerfile.baseline Cache Miss",
  },
  {
    id: "m1-trivy-ci-gate",
    chapterId: "m1",
    label: "5. Trivy CI Security Gate",
    description: "CI สแกน Trivy HIGH/CRITICAL + บังคับ non-root UID 10001 และ readOnlyRootFilesystem",
  },
  {
    id: "m1-opentofu-2stage",
    chapterId: "m1",
    label: "6. OpenTofu 2-Stage IaC Flow",
    description: "แยก Stage 1 (Cluster/Network) ออกจาก Stage 2 (Helm + hf-model-cache-pvc)",
  },
];

export function buildM1TraceSession(
  scenarioId: string,
  sandbox?: TraceSandboxConfig,
): SimulationSession {
  const arrivalRate = sandbox?.arrivalRate ?? (scenarioId === "m1-normal-predict" ? 10 : 50);
  const bounded = sandbox?.bounded ?? true;
  const hfHomeWritable =
    sandbox?.hfHomeWritable ?? (scenarioId === "m1-unmount-hf-home" ? false : true);

  switch (scenarioId) {
    case "m1-normal-predict": {
      const q = computeQueueMetrics({
        arrivalRate,
        maxConcurrent: 8,
        serviceSec: 0.5,
        bounded,
      });
      const probes = computeProbes({
        hfHomeWritable,
        inFlight: 4,
        maxConcurrent: 8,
        eventLoopAlive: true,
      });
      return {
        sessionId: "m1-normal-predict",
        chapterId: "m1",
        scenarioId,
        scenarioTitle: "Normal /v1/predict (UID 10001 + ReadOnly RootFS)",
        scenarioSubtitle: "ทราฟฟิกอยู่ในขีดความสามารถ μ=16 req/s และ HF_HOME mount ปกติ",
        modeNote: GUARDRAIL_10_M1,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-m1-norm-01",
            label: `POST /v1/predict (λ=${arrivalRate})`,
            fromNode: "client",
            toNode: "sem",
            status: "ok",
            pdu: {
              protocol: "HTTP/1.1",
              method: "POST",
              path: "/v1/predict",
              before: { arrivalRate, capacityRps: q.capacityRps },
              after: { acceptedRps: q.acceptedRps, shedRps: q.shedRps },
              changedKeys: ["acceptedRps"],
            },
            graphPatch: {
              nodeMetrics: {
                client: { health: "healthy", badgeText: `${arrivalRate} req/s` },
                sem: { queueDepth: 4, health: "healthy", badgeText: "SEMAPHORE OK" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/app/main.py",
              symbol: "predict",
            },
            narrationTh: `Client ส่งทราฟฟิก ${arrivalRate} req/s เข้า Bounded Semaphore (ความจุ μ=${q.capacityRps} req/s) — ผ่านทั้งหมด ${q.acceptedRps} req/s`,
          },
          {
            step: 1,
            tMs: 12,
            plane: "security",
            packetId: "pkt-m1-norm-02",
            label: `FastAPI UID 10001 (/readyz ${probes.readyz})`,
            fromNode: "sem",
            toNode: "app",
            status: probes.readyz === 200 ? "ok" : "error",
            pdu: {
              protocol: "FastAPI + Non-Root SecurityContext",
              before: { runAsUser: 10001, readOnlyRootFilesystem: true },
              after: { healthz: probes.healthz, readyz: probes.readyz, latencyMs: q.expectedLatencyMs },
              changedKeys: ["healthz", "readyz"],
            },
            graphPatch: {
              nodeMetrics: {
                app: {
                  health: probes.readyz === 200 ? "healthy" : "degraded",
                  latencyMs: q.expectedLatencyMs,
                  badgeText: `UID 10001 · ${probes.readyz}`,
                },
              },
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/app/main.py",
              symbol: "readyz",
            },
            narrationTh: `FastAPI (UID 10001, readOnlyRootFilesystem: true) ประมวลผลด้วยเวลาคาดหมาย ${q.expectedLatencyMs}ms (/healthz=${probes.healthz}, /readyz=${probes.readyz})`,
          },
          {
            step: 2,
            tMs: 24,
            plane: "data",
            packetId: "pkt-m1-norm-03",
            label: hfHomeWritable ? "HF_HOME RW Hit" : "HF_HOME Unwritable",
            fromNode: "app",
            toNode: "pvc",
            status: hfHomeWritable ? "cached" : "error",
            pdu: {
              protocol: "POSIX Mount (/cache/huggingface + /tmp)",
              before: { HF_HOME: "/cache/huggingface", tmpMount: "emptyDir" },
              after: { hfHomeWritable, reason: probes.reason },
              changedKeys: ["hfHomeWritable", "reason"],
            },
            graphPatch: {
              nodeMetrics: {
                pvc: {
                  health: hfHomeWritable ? "healthy" : "critical",
                  badgeText: hfHomeWritable ? "RW MOUNTED" : "UNWRITABLE",
                },
              },
            },
            codeRef: {
              file: "../handbook/chapters/01-foundations-containers-iac.md",
              symbol: "readOnlyRootFilesystem",
            },
            narrationTh: hfHomeWritable
              ? "Pod อ่าน/เขียนแคชผ่าน HF_HOME PVC และ /tmp emptyDir โดย RootFS ของ Container ยังคงเป็น Read-Only 100%"
              : "HF_HOME เขียนไม่ได้ ทำให้ /readyz สลับเป็น 503 ทันที",
          },
        ],
      };
    }

    case "m1-unmount-hf-home": {
      const probes = computeProbes({
        hfHomeWritable,
        inFlight: 8,
        maxConcurrent: 8,
        eventLoopAlive: true,
      });
      return {
        sessionId: "m1-unmount-hf-home",
        chapterId: "m1",
        scenarioId,
        scenarioTitle: "Unmount HF_HOME: /readyz 503 vs /healthz 200",
        scenarioSubtitle: "แยก Readiness (503 ถอดจาก EndpointSlice) ออกจาก Liveness (200 ไม่ฆ่า Pod)",
        modeNote: GUARDRAIL_10_M1,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m1-hf-01",
            label: hfHomeWritable ? "HF_HOME Writable" : "HF_HOME Unwritable!",
            fromNode: "app",
            toNode: "pvc",
            status: hfHomeWritable ? "ok" : "error",
            pdu: {
              protocol: "Probe Check (os.access)",
              before: { readOnlyRootFilesystem: true, HF_HOME: "/cache/huggingface" },
              after: { hfHomeWritable, eventLoopAlive: true },
              changedKeys: ["hfHomeWritable"],
            },
            graphPatch: {
              nodeMetrics: {
                pvc: {
                  health: hfHomeWritable ? "healthy" : "critical",
                  badgeText: hfHomeWritable ? "WRITABLE" : "RO / UNMOUNTED",
                },
              },
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/app/main.py",
              symbol: "readyz",
            },
            narrationTh: hfHomeWritable
              ? "HF_HOME mount แบบ RW ปกติ — Pod พร้อมรับทราฟฟิก"
              : "HF_HOME ถูก Unmount หรือเขียนไม่ได้ภายใต้ readOnlyRootFilesystem: true",
          },
          {
            step: 1,
            tMs: 15,
            plane: "control",
            packetId: "pkt-m1-hf-02",
            label: `/readyz ${probes.readyz} vs /healthz ${probes.healthz}`,
            fromNode: "sem",
            toNode: "app",
            status: probes.readyz === 503 ? "shed_429" : "ok",
            pdu: {
              protocol: "Kubelet HTTP Probe",
              before: { endpointSliceActive: true },
              after: {
                healthz: probes.healthz,
                readyz: probes.readyz,
                reason: probes.reason,
                podRestarted: false,
              },
              changedKeys: ["healthz", "readyz", "reason"],
            },
            graphPatch: {
              nodeMetrics: {
                app: {
                  health: probes.readyz === 503 ? "degraded" : "healthy",
                  badgeText: `H:${probes.healthz} R:${probes.readyz}`,
                },
              },
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/app/main.py",
              symbol: "healthz",
            },
            narrationTh:
              probes.readyz === 503
                ? `/readyz คืน 503 (${probes.reason}) → K8s ถอด Pod ออกจาก EndpointSlice ชั่วคราว แต่ /healthz ยังคง 200 จึงไม่เกิด CrashLoopBackOff`
                : `/readyz 200 และ /healthz 200 — Pod อยู่ใน EndpointSlice ปกติ`,
          },
        ],
      };
    }

    case "m1-dockerfile-uv-cache": {
      return {
        sessionId: "m1-dockerfile-uv-cache",
        chapterId: "m1",
        scenarioId,
        scenarioTitle: "Dockerfile.baseline vs uv Multi-Stage Layer Cache",
        scenarioSubtitle: "Lockfile-first + UV_COMPILE_BYTECODE=1 + Non-root UID 10001",
        modeNote: GUARDRAIL_10_M1,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m1-uv-01",
            label: "Baseline Cache MISS",
            fromNode: "client",
            toNode: "app",
            status: "failover",
            pdu: {
              protocol: "Dockerfile.baseline",
              before: { copyOrder: "COPY . . before pip install" },
              after: { layerCache: "MISS", bakedWeightsSec: COLD_START_COMPARISON.bakedSec },
              changedKeys: ["layerCache"],
            },
            graphPatch: {
              nodeMetrics: {
                app: { health: "degraded", badgeText: "CACHE MISS" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/Dockerfile.baseline",
              symbol: "Dockerfile.baseline",
            },
            narrationTh: `Dockerfile.baseline คัดลอกซอร์สโค้ดก่อนติดตั้งแพ็กเกจ → แก้โค้ดบรรทัดเดียวทำให้ Layer Cache MISS และต้องโหลด dependency ใหม่ทั้งหมด`,
          },
          {
            step: 1,
            tMs: 30,
            plane: "data",
            packetId: "pkt-m1-uv-02",
            label: "uv Multi-Stage HIT",
            fromNode: "app",
            toNode: "pvc",
            status: "cached",
            pdu: {
              protocol: "Dockerfile (uv multi-stage)",
              before: { UV_COMPILE_BYTECODE: 0 },
              after: {
                UV_COMPILE_BYTECODE: 1,
                lockfileCache: "HIT",
                runAsUser: 10001,
                sharedPvcBootSec: COLD_START_COMPARISON.sharedPvcSec,
              },
              changedKeys: ["UV_COMPILE_BYTECODE", "lockfileCache"],
            },
            graphPatch: {
              nodeMetrics: {
                app: { health: "healthy", badgeText: "uv CACHE HIT" },
                pvc: { health: "healthy", badgeText: `${COLD_START_COMPARISON.sharedPvcSec}s BOOT` },
              },
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/Dockerfile",
              symbol: "UV_COMPILE_BYTECODE",
            },
            narrationTh: `uv multi-stage แยก uv.lock/pyproject.toml ก่อน COPY src + เปิด UV_COMPILE_BYTECODE=1 + แยก weights ไป PVC (${COLD_START_COMPARISON.sharedPvcSec}s vs ${COLD_START_COMPARISON.bakedSec}s)`,
          },
        ],
      };
    }

    case "m1-trivy-ci-gate": {
      return {
        sessionId: "m1-trivy-ci-gate",
        chapterId: "m1",
        scenarioId,
        scenarioTitle: "Trivy CI Security Gate & Non-Root Enforcement",
        scenarioSubtitle: "บล็อก Image ที่มี CVE ระดับ HIGH/CRITICAL หรือรันด้วย root (UID 0)",
        modeNote: GUARDRAIL_10_M1,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "security",
            packetId: "pkt-m1-trivy-01",
            label: "Build Image (UID 10001)",
            fromNode: "client",
            toNode: "app",
            status: "ok",
            pdu: {
              protocol: "OCI Container Build",
              before: { user: "root (UID 0)" },
              after: { user: "appuser (UID 10001)", readOnlyRootFilesystem: true },
              changedKeys: ["user", "readOnlyRootFilesystem"],
            },
            graphPatch: {
              nodeMetrics: {
                app: { health: "healthy", badgeText: "UID 10001" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/Dockerfile",
              symbol: "USER 10001",
            },
            narrationTh: "สร้าง OCI Image แบบ multi-stage โดยกำหนด USER 10001 และ readOnlyRootFilesystem: true",
          },
          {
            step: 1,
            tMs: 40,
            plane: "security",
            packetId: "pkt-m1-trivy-02",
            label: "Trivy Scan PASS",
            fromNode: "app",
            toNode: "trivy-gate",
            status: "ok",
            pdu: {
              protocol: "Trivy Image Scanner",
              before: { severityFilter: "HIGH,CRITICAL", exitCodeOnFail: 1 },
              after: { criticalCves: 0, highCves: 0, gateStatus: "PASS" },
              changedKeys: ["gateStatus"],
            },
            graphPatch: {
              spawnNodes: [
                {
                  id: "trivy-gate",
                  x: 385,
                  y: 145,
                  data: {
                    label: "Trivy CI Gate",
                    role: "CVE Scanner (HIGH,CRITICAL)",
                    guardrail: "Fail pipeline if CVE >= HIGH or UID == 0",
                    tone: "emerald",
                    specs: { Severity: "HIGH,CRITICAL", ExitCode: "1 on vuln" },
                    metrics: { health: "healthy", badgeText: "0 HIGH/CRIT" },
                  },
                },
              ],
              spawnEdges: [
                { id: "m1-trivy-e1", source: "app", target: "trivy-gate", dashed: true },
              ],
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/verify_m1.sh",
              symbol: "trivy",
            },
            narrationTh: "CI รัน Trivy สแกน Image ก่อน Push เข้า Registry — ตรวจไม่พบ CVE ระดับ HIGH/CRITICAL จึงผ่าน Gate",
          },
        ],
      };
    }

    case "m1-opentofu-2stage": {
      return {
        sessionId: "m1-opentofu-2stage",
        chapterId: "m1",
        scenarioId,
        scenarioTitle: "OpenTofu 2-Stage IaC Flow",
        scenarioSubtitle: "แยก Stage 1 (Cluster/Network) ออกจาก Stage 2 (K8s/Helm/PVC) เพื่อเลี่ยง Provider Cycle",
        modeNote: GUARDRAIL_10_M1,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "control",
            packetId: "pkt-m1-tofu-01",
            label: "Validate IaC Plan",
            fromNode: "client",
            toNode: "app",
            status: "ok",
            pdu: {
              protocol: "OpenTofu CLI",
              before: { singleStageProblem: "K8s provider fails before cluster exists" },
              after: { strategy: "2-stage apply", stateLocked: true },
              changedKeys: ["strategy"],
            },
            graphPatch: {
              nodeMetrics: {
                client: { health: "healthy", badgeText: "tofu plan" },
              },
            },
            codeRef: {
              file: "../handbook/chapters/01-foundations-containers-iac.md",
              symbol: "opentofu-2stage",
            },
            narrationTh: "แก้ปัญหา Provider Dependency Cycle ด้วยการแยก OpenTofu เป็น 2 Stage (Cluster ก่อน แล้วค่อย Platform)",
          },
          {
            step: 1,
            tMs: 50,
            plane: "control",
            packetId: "pkt-m1-tofu-02",
            label: "Stage 1 → Stage 2 Apply",
            fromNode: "tofu-s1",
            toNode: "tofu-s2",
            status: "scaling",
            pdu: {
              protocol: "OpenTofu State Output",
              before: { stage1: "Cluster ai-platform-local + kubeconfig" },
              after: { stage2: "ns ai-platform + hf-model-cache-pvc + Helm", drift: 0 },
              changedKeys: ["stage2"],
            },
            graphPatch: {
              spawnNodes: [
                {
                  id: "tofu-s1",
                  x: 190,
                  y: 145,
                  data: {
                    label: "Tofu Stage 1",
                    role: "Infra / Cluster Provisioning",
                    guardrail: "Outputs kubeconfig before K8s provider init",
                    tone: "cyan",
                    specs: { Target: "Kind / VPC+GKE" },
                    metrics: { health: "healthy", badgeText: "STAGE 1 OK" },
                  },
                },
                {
                  id: "tofu-s2",
                  x: 580,
                  y: 145,
                  data: {
                    label: "Tofu Stage 2",
                    role: "Helm + hf-model-cache-pvc",
                    guardrail: "Reads Stage 1 remote state cleanly",
                    tone: "emerald",
                    specs: { Namespace: "ai-platform", PVC: "hf-model-cache-pvc" },
                    metrics: { health: "healthy", badgeText: "STAGE 2 OK" },
                  },
                },
              ],
              spawnEdges: [
                { id: "m1-tofu-e1", source: "tofu-s1", target: "tofu-s2", dashed: true },
                { id: "m1-tofu-e2", source: "tofu-s2", target: "pvc", dashed: true },
              ],
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/verify_m1.sh",
              symbol: "tofu",
            },
            narrationTh: "Stage 1 สร้าง Cluster และส่งออก kubeconfig ให้ Stage 2 เพื่อ Deploy Namespace ai-platform และ hf-model-cache-pvc อย่างเป็นระบบ",
          },
        ],
      };
    }

    case "m1-bounded-429-vs-zombie":
    default: {
      const unboundedQ = computeQueueMetrics({
        arrivalRate,
        maxConcurrent: 8,
        serviceSec: 0.5,
        bounded: false,
      });
      const boundedQ = computeQueueMetrics({
        arrivalRate,
        maxConcurrent: 8,
        serviceSec: 0.5,
        bounded,
      });
      const isBurst = arrivalRate > boundedQ.capacityRps;
      return {
        sessionId: "m1-bounded-429-vs-zombie",
        chapterId: "m1",
        scenarioId: "m1-bounded-429-vs-zombie",
        scenarioTitle: "Bounded Semaphore HTTP 429 vs Unbounded Zombie OOM",
        scenarioSubtitle: `Little's Law L = λW (λ=${arrivalRate} req/s vs μ=${boundedQ.capacityRps} req/s)`,
        modeNote: GUARDRAIL_10_M1,
        events: [
          {
            step: 0,
            tMs: 0,
            plane: "data",
            packetId: "pkt-m1-burst-01",
            label: `Burst λ=${arrivalRate} req/s`,
            fromNode: "client",
            toNode: "sem",
            status: isBurst ? "failover" : "ok",
            pdu: {
              protocol: "HTTP Burst Load",
              method: "POST",
              path: "/v1/predict",
              before: { capacityRps: boundedQ.capacityRps },
              after: { arrivalRate, overflowRps: Math.max(0, arrivalRate - boundedQ.capacityRps) },
              changedKeys: ["arrivalRate", "overflowRps"],
            },
            graphPatch: {
              nodeMetrics: {
                client: { health: isBurst ? "degraded" : "healthy", badgeText: `λ=${arrivalRate} req/s` },
                sem: { queueDepth: 8, health: isBurst ? "degraded" : "healthy" },
              },
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/app/main.py",
              symbol: "SEMAPHORE",
            },
            narrationTh: `Client ยิง Burst ${arrivalRate} req/s เข้ามาชนความจุประมวลผล μ=${boundedQ.capacityRps} req/s (maxConcurrent=8, W=0.5s)`,
          },
          {
            step: 1,
            tMs: 15,
            plane: "control",
            packetId: "pkt-m1-burst-02",
            label: bounded ? `HTTP 429 Shed (${boundedQ.shedRps}/s)` : `Zombie Backlog (${unboundedQ.expectedLatencyMs}ms)`,
            fromNode: "sem",
            toNode: "client",
            status: bounded ? (isBurst ? "shed_429" : "ok") : isBurst ? "error" : "ok",
            pdu: {
              protocol: bounded ? "Bounded asyncio.Semaphore (80ms)" : "Unbounded Queue (No Limit)",
              before: { bounded, arrivalRate },
              after: {
                acceptedRps: boundedQ.acceptedRps,
                shedRps: boundedQ.shedRps,
                backlogPerSec: boundedQ.backlogPerSec,
                expectedLatencyMs: boundedQ.expectedLatencyMs,
              },
              changedKeys: ["shedRps", "backlogPerSec", "expectedLatencyMs"],
            },
            graphPatch: {
              nodeMetrics: {
                sem: {
                  queueDepth: bounded ? 8 : Math.round(8 + unboundedQ.backlogPerSec),
                  health: bounded ? "healthy" : isBurst ? "critical" : "healthy",
                  badgeText: bounded ? `429 SHED ${boundedQ.shedRps}/s` : `ZOMBIE +${unboundedQ.backlogPerSec}/s`,
                },
              },
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/app/main.py",
              symbol: "acquire_semaphore",
            },
            narrationTh: bounded
              ? `Bounded Semaphore ตัดส่วนเกิน ${boundedQ.shedRps} req/s ด้วย HTTP 429 (<2ms) เพื่อรักษา Latency ของ ${boundedQ.acceptedRps} req/s ที่รับไว้ให้อยู่ที่ ${boundedQ.expectedLatencyMs}ms (ไม่มี Zombie Work)`
              : `Unbounded Mode: คิวพอกพูน +${unboundedQ.backlogPerSec} req/s ทุกวินาที ดัน Latency พุ่งเป็น ${unboundedQ.expectedLatencyMs}ms และทำ Zombie Work จน Pod เสี่ยง OOMKilled!`,
          },
          {
            step: 2,
            tMs: 500,
            plane: "data",
            packetId: "pkt-m1-burst-03",
            label: `200 OK (${boundedQ.acceptedRps} req/s)`,
            fromNode: "sem",
            toNode: "app",
            status: bounded ? "ok" : isBurst ? "error" : "ok",
            pdu: {
              protocol: "FastAPI Worker",
              before: { acceptedRps: boundedQ.acceptedRps },
              after: {
                httpStatus: bounded ? 200 : isBurst ? 504 : 200,
                p95LatencyMs: boundedQ.expectedLatencyMs,
              },
              changedKeys: ["httpStatus", "p95LatencyMs"],
            },
            graphPatch: {
              nodeMetrics: {
                app: {
                  health: bounded ? "healthy" : isBurst ? "critical" : "healthy",
                  latencyMs: boundedQ.expectedLatencyMs,
                  badgeText: bounded ? `${boundedQ.expectedLatencyMs}ms OK` : `${boundedQ.expectedLatencyMs}ms LAG`,
                },
              },
            },
            codeRef: {
              file: "../handbook/labs/m1-foundations/app/main.py",
              symbol: "predict",
            },
            narrationTh: bounded
              ? `คำขอที่ผ่าน Semaphore (${boundedQ.acceptedRps} req/s) ทำงานเสร็จใน ${boundedQ.expectedLatencyMs}ms โดยไม่ล่มทั้งระบบ`
              : `Worker สำลัก Zombie requests ที่ค้างในคิว ส่งผลให้แม้แต่คำขอปกติต้องรอนาน ${boundedQ.expectedLatencyMs}ms`,
          },
        ],
      };
    }
  }
}
