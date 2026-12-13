import { getContext } from "./context";
import { isRecord } from "@utils/guards";
import { couldNot, wrote, type WriteResult } from "@utils/writeResult";
import { log } from "@utils/log";
import { releaseAnswer } from "./gpuLeaseAnswer";
import { abortableSleep, waitWhileBusy } from "@utils/leaseWait";
import { waitHolds } from "@utils/waitHolds";

const URL = "/api/plugins/story-orchestrator-gpu";

const post = async (route: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> =>
  fetch(`${URL}/${route}`, {
    method: "POST", headers: getContext().getRequestHeaders?.() ?? { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal,
  });

/** A grant from the broker, or `brokered: false` when the plugin is not installed: a missing broker
 *  must leave the image path open (no model switching) rather than block every render. */
export interface GpuReservation { lease: string | null; brokered: boolean; refusal?: "memory" }

/** What a render needs, so a managed controller can size the text residency before the image loads:
 *  the models used, the base render size and whether a hires pass follows. The controller estimates
 *  from these when no measured footprint exists yet. */
export interface GpuRequest {
  workflowKey?: string;
  modelFiles?: Array<{ kind: string; name: string }>;
  width?: number;
  height?: number;
  hires?: boolean;
  needGpuMiB?: number;
  needRamMiB?: number;
  signal?: AbortSignal;
  foreground?: boolean;
  startOnly?: boolean;
  background?: boolean;
  picture?: boolean;
}

export const BROKER_ADAPTERS = ["none", "observe", "supervise", "managed"] as const;
export const BROKER_STATES = ["idle", "text-loaded", "image", "waiting", "held", "degraded"] as const;
export type BrokerState = (typeof BROKER_STATES)[number];

export interface GpuBrokerStatus { adapter: (typeof BROKER_ADAPTERS)[number]; guarding: boolean; activeText?: number; waitingText?: number; fairImages?: boolean;
  gpuFreeMiB?: number; ramAvailableMiB?: number; reserveGpuMiB?: number; reserveRamMiB?: number;
  state?: BrokerState; mayRetain?: boolean; lastError?: string; listenPort?: number }

export async function gpuBrokerStatus(): Promise<GpuBrokerStatus | null> {
  let response: Response;
  try {
    response = await fetch(`${URL}/status`, { headers: getContext().getRequestHeaders?.() ?? { "Content-Type": "application/json" } });
  } catch { return null; }
  if (!response.ok) return null;
  const data: unknown = await response.json().catch(() => null);
  if (!isRecord(data) || typeof data.adapter !== "string" || !(BROKER_ADAPTERS as readonly string[]).includes(data.adapter)) return null;
  const telemetry = isRecord(data.telemetry) ? data.telemetry : {};
  const host = isRecord(telemetry.host) ? telemetry.host : {};
  const gpu = Array.isArray(telemetry.gpus) && isRecord(telemetry.gpus[0]) ? telemetry.gpus[0] : {};
  const reserves = isRecord(data.reserves) ? data.reserves : {};
  const mib = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
  return { adapter: data.adapter as GpuBrokerStatus["adapter"], guarding: data.guarding === true,
    ...(typeof data.activeText === "number" ? { activeText: data.activeText } : {}),
    ...(typeof data.waitingText === "number" ? { waitingText: data.waitingText } : {}),
    ...(data.fairImages === true ? { fairImages: true } : {}),
    ...(typeof gpu.freeMiB === "number" ? { gpuFreeMiB: gpu.freeMiB } : {}),
    ...(typeof host.availableMiB === "number" ? { ramAvailableMiB: host.availableMiB } : {}),
    ...(mib(reserves.gpuMiB) ? { reserveGpuMiB: reserves.gpuMiB } : {}),
    ...(mib(reserves.ramMiB) ? { reserveRamMiB: reserves.ramMiB } : {}),
    ...(typeof data.state === "string" && (BROKER_STATES as readonly string[]).includes(data.state) ? { state: data.state as BrokerState } : {}),
    ...(typeof data.mayRetain === "boolean" ? { mayRetain: data.mayRetain } : {}),
    ...(typeof data.lastError === "string" && data.lastError ? { lastError: data.lastError } : {}),
    ...(typeof data.listenPort === "number" ? { listenPort: data.listenPort } : {}) };
}

let foregroundWaiting = 0;

const leaseHolds = new Map<string, () => void>();

const heldLease = (request: GpuRequest, reservation: GpuReservation): GpuReservation => {
  if (reservation.brokered && reservation.lease) leaseHolds.set(reservation.lease, waitHolds.hold(request.picture ? "image" : "gpu", request.workflowKey));
  return reservation;
};

export async function reserveGpu(request: GpuRequest = {}): Promise<GpuReservation> {
  const wait = { signal: request.signal, now: Date.now, sleep: abortableSleep, queued: () => waitHolds.queue() };
  if (!request.foreground) return heldLease(request, await waitWhileBusy(() => reserveOnce(request), { ...wait, held: () => foregroundWaiting > 0 }));
  foregroundWaiting += 1;
  try { return heldLease(request, await waitWhileBusy(() => reserveOnce(request), wait)); }
  finally { foregroundWaiting -= 1; }
}

async function reserveOnce(request: GpuRequest): Promise<GpuReservation> {
  let response: Response;
  try {
    response = await post("lease", { workflowKey: request.workflowKey, modelFiles: request.modelFiles,
      width: request.width, height: request.height, hires: request.hires,
      ...(request.needGpuMiB ? { needGpuMiB: request.needGpuMiB } : {}), ...(request.needRamMiB ? { needRamMiB: request.needRamMiB } : {}),
      ...(request.startOnly ? { startOnly: true } : {}), ...(request.background ? { background: true } : {}) }, request.signal);
  } catch (error) {
    log.warn("GPU broker connection failed", error);
    throw new Error("The GPU broker could not be reached. The image was not rendered.");
  }
  if (response.status === 404 || response.status === 501) return { lease: null, brokered: false };
  const data: unknown = await response.json().catch(() => null);
  if (response.ok && isRecord(data) && data.brokered === false && data.lease === null) {
    if (typeof data.warning === "string") log.info("GPU broker passed the image through", data.warning);
    return { lease: null, brokered: false, ...(data.refused === "memory" ? { refusal: "memory" as const } : {}) };
  }
  if (!response.ok) throw new Error(isRecord(data) && typeof data.error === "string" ? data.error : "The local GPU broker refused the image lease.");
  if (!isRecord(data) || typeof data.lease !== "string" || !data.lease) throw new Error("The GPU broker did not grant an image lease.");
  return { lease: data.lease, brokered: true };
}

export async function releaseGpu(lease: string | null): Promise<WriteResult<{ released: boolean }>> {
  if (lease) { leaseHolds.get(lease)?.(); leaseHolds.delete(lease); }
  if (!lease) return wrote({ released: false });
  const response = await post("release", { lease });
  return releaseAnswer(response.ok, await response.json().catch(() => null));
}

export async function renewGpu(lease: string | null): Promise<WriteResult<{ renewed: boolean }>> {
  if (!lease) return wrote({ renewed: false });
  const response = await post("renew", { lease });
  const data: unknown = await response.json().catch(() => null);
  return response.ok && isRecord(data) && data.renewed === true ? wrote({ renewed: true }) : couldNot("The GPU broker lease expired. Stop this batch and check the broker.");
}

export async function controlGpu(action: "unload" | "automatic"): Promise<WriteResult<{ applied: boolean }>> {
  let response: Response;
  try { response = await post(`control/${action}`, {}); } catch { return couldNot("The GPU broker could not be reached."); }
  if (response.status === 404 || response.status === 501) return wrote({ applied: false });
  const data: unknown = await response.json().catch(() => null);
  return response.ok ? wrote({ applied: true }) : couldNot(isRecord(data) && typeof data.error === "string" ? data.error : `The GPU broker refused ${action}.`);
}

export interface ImageBurstRequest { count: number; ttlMs?: number; kind?: string }

export async function openImageBurst(request: ImageBurstRequest): Promise<WriteResult<{ burst: string | null }>> {
  let response: Response;
  try {
    response = await post("burst", { count: Math.max(1, Math.min(64, Math.round(request.count))), ttlMs: request.ttlMs, kind: request.kind });
  } catch { return couldNot("The GPU broker could not be reached to announce the image burst."); }
  if (response.status === 404 || response.status === 501) return wrote({ burst: null });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !isRecord(data) || typeof data.burst !== "string") {
    return couldNot(isRecord(data) && typeof data.error === "string" ? data.error : "The GPU broker did not accept the image burst.");
  }
  return wrote({ burst: data.burst });
}

export async function closeImageBurst(burst: string | null): Promise<WriteResult<{ closed: boolean }>> {
  if (!burst) return wrote({ closed: false });
  let response: Response;
  try { response = await post("burst", { close: burst }); } catch { return couldNot("The GPU broker could not be reached to close the image burst."); }
  const data: unknown = await response.json().catch(() => null);
  return response.ok && isRecord(data) ? wrote({ closed: data.closed === true }) : couldNot("The GPU broker did not close the image burst; it ends on its deadline.");
}
