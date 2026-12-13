import { getContext } from "./context";
import { isRecord } from "@utils/guards";
import { couldNot, wrote, type WriteResult } from "@utils/writeResult";
import { randomId } from "@utils/uuid";

const ROOT = "/api/plugins/story-orchestrator-media/prep";
const headers = () => getContext().getRequestHeaders?.() ?? { "Content-Type": "application/json" };

export type PrepStatus = "pending" | "running" | "done" | "graded" | "rejected" | "failed";
export interface PrepLedgerRow { key: string; status: PrepStatus; attempts: number; file?: string; sha256?: string; reason?: string; ms?: number; at?: string }
export interface PrepDestination { kind: "background" | "focus" | "candidate"; file: string }
export interface PreparedFile { url: string; file: string; sha256: string }
export interface PreparedPresence extends PrepDestination { exists: boolean; owned: boolean; sha256: string | null; url: string | null }

async function call(route: string, body?: unknown, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(`${ROOT}${route}`, { headers: headers(), signal, ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }) });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(isRecord(data) && typeof data.error === "string" ? data.error : "Install the media plugin and restart SillyTavern to prepare stories.");
  return data;
}

const rowsOf = (data: unknown): Record<string, PrepLedgerRow> => (isRecord(data) && isRecord(data.rows) ? data.rows as Record<string, PrepLedgerRow> : {});

export async function readPrepLedger(story: string, signal?: AbortSignal): Promise<Record<string, PrepLedgerRow>> {
  return rowsOf(await call(`/ledger/${encodeURIComponent(story)}`, undefined, signal));
}

export async function writePrepLedger(story: string, rows: Record<string, PrepLedgerRow | null>): Promise<WriteResult<{ rows: number }>> {
  try {
    const written = rowsOf(await call(`/ledger/${encodeURIComponent(story)}`, { rows }));
    return wrote({ rows: Object.keys(written).length });
  } catch (error) { return couldNot(error instanceof Error ? error.message : String(error)); }
}

export async function preparedPresence(files: PrepDestination[], signal?: AbortSignal): Promise<PreparedPresence[]> {
  const data = await call("/exists", { files }, signal);
  return isRecord(data) && Array.isArray(data.files) ? data.files.filter((row): row is PreparedPresence => isRecord(row) && typeof row.file === "string" && typeof row.exists === "boolean") : [];
}

export async function promotePrepared(from: PrepDestination, dest: PrepDestination): Promise<WriteResult<PreparedFile>> {
  try {
    const saved = await call("/promote", { from, dest });
    return isRecord(saved) && typeof saved.url === "string" && typeof saved.sha256 === "string" && typeof saved.file === "string"
      ? wrote({ url: saved.url, file: saved.file, sha256: saved.sha256 }) : couldNot("The picture was not moved into place.");
  } catch (error) { return couldNot(error instanceof Error ? error.message : String(error)); }
}

export async function renderPrepared(key: string, graph: Record<string, unknown>, dest: PrepDestination, signal: AbortSignal, poll = 1500): Promise<WriteResult<PreparedFile>> {
  const id = randomId();
  const cancel = () => { void call(`/jobs/${id}/cancel`, {}).catch(() => {}); };
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    let job = await call("/jobs", { id, key, graph }, signal);
    while (!signal.aborted) {
      if (!isRecord(job) || typeof job.status !== "string") return couldNot("The preparation job has no status.");
      if (job.status === "complete") break;
      if (job.status === "failed" || job.status === "cancelled") return couldNot(typeof job.error === "string" ? job.error : "The picture was cancelled.");
      await new Promise<void>((resolve) => setTimeout(resolve, poll));
      job = await call(`/jobs/${id}`, undefined, signal);
    }
    signal.throwIfAborted();
    const saved = await call(`/jobs/${id}/save`, { key, dest }, signal);
    return isRecord(saved) && typeof saved.url === "string" && typeof saved.sha256 === "string" && typeof saved.file === "string"
      ? wrote({ url: saved.url, file: saved.file, sha256: saved.sha256 }) : couldNot("The prepared picture was not saved.");
  } finally { signal.removeEventListener("abort", cancel); }
}
