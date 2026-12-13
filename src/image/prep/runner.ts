import type { WriteResult } from "@utils/writeResult";
import type { PrepLedgerRow, PrepDestination, PreparedFile } from "@services/stHost/prepFiles";
import type { PrepItem, PrepModels } from "./demand";
import type { CriticVerdict } from "./critic";
import { FOCUS_SIZE, PLACE_SIZE, editImageGraph, textToImageGraph } from "./graphs";

export const PREP_MAX_ATTEMPTS = 3;

export interface PrepProgress { done: number; total: number; current: string | null; rendered: number; skipped: number; rejected: number; failed: number }

export interface PrepRunnerDeps {
  items: PrepItem[];
  models: PrepModels;
  ledger: Record<string, PrepLedgerRow>;
  present: ReadonlySet<string>;
  writeRow: (id: string, row: PrepLedgerRow) => Promise<boolean>;
  render: (key: string, graph: Record<string, unknown>, dest: PrepDestination, signal: AbortSignal) => Promise<WriteResult<PreparedFile>>;
  promote: (from: PrepDestination, dest: PrepDestination) => Promise<WriteResult<PreparedFile>>;
  reference: (url: string, signal: AbortSignal) => Promise<{ name: string; width: number; height: number }>;
  critic: (item: PrepItem, candidateUrl: string, baseUrl: string | null, signal: AbortSignal) => Promise<CriticVerdict>;
  stillOwned: () => boolean;
  onProgress?: (progress: PrepProgress) => void;
  now?: () => number;
}

export const destinationFor = (item: PrepItem): PrepDestination => ({ kind: item.flow === "focus" ? "focus" : "background", file: item.file });

export const urlOf = (dest: PrepDestination): string => (dest.kind === "background" ? `/backgrounds/${encodeURIComponent(dest.file)}`
  : dest.kind === "focus" ? `/user/images/so-focus/${encodeURIComponent(dest.file)}` : `/user/images/so-prep-candidates/${encodeURIComponent(dest.file)}`);

export const isDone = (item: PrepItem, ledger: Record<string, PrepLedgerRow>, present: ReadonlySet<string>): boolean =>
  ledger[item.id]?.key === item.key && ledger[item.id]?.status === "done" && present.has(item.file.toLowerCase());

export async function runPrep(deps: PrepRunnerDeps, signal: AbortSignal): Promise<PrepProgress> {
  const now = deps.now ?? Date.now;
  const progress: PrepProgress = { done: 0, total: deps.items.length, current: null, rendered: 0, skipped: 0, rejected: 0, failed: 0 };
  const ready = new Map<string, string>();
  const report = () => deps.onProgress?.({ ...progress });
  for (const item of deps.items) {
    if (signal.aborted || !deps.stillOwned()) break;
    progress.current = item.label;
    report();
    if (isDone(item, deps.ledger, deps.present)) {
      ready.set(item.id, urlOf(destinationFor(item)));
      progress.skipped += 1;
      progress.done += 1;
      continue;
    }
    const outcome = await prepareOne(deps, item, ready, signal, now).catch(async (error: unknown): Promise<Outcome> => {
      if (signal.aborted || !deps.stillOwned()) return { status: "stopped" };
      await deps.writeRow(item.id, { key: item.key, status: "failed", attempts: 1, reason: (error instanceof Error ? error.message : String(error)).slice(0, 300) });
      return { status: "failed" };
    });
    if (!deps.stillOwned()) break;
    if (outcome.status === "done") { ready.set(item.id, outcome.url); progress.rendered += 1; }
    if (outcome.status === "rejected") progress.rejected += 1;
    if (outcome.status === "failed") progress.failed += 1;
    if (outcome.status !== "stopped") progress.done += 1;
  }
  progress.current = null;
  report();
  return progress;
}

const MAX_EDGE = 2048;

export const keepSize = (size: { width: number; height: number }): { width: number; height: number } => {
  const scale = Math.min(1, MAX_EDGE / Math.max(size.width, size.height));
  return { width: Math.max(64, Math.round((size.width * scale) / 8) * 8), height: Math.max(64, Math.round((size.height * scale) / 8) * 8) };
};

type Outcome = { status: "done"; url: string } | { status: "rejected" | "failed" | "stopped" };

async function prepareOne(deps: PrepRunnerDeps, item: PrepItem, ready: Map<string, string>, signal: AbortSignal, now: () => number): Promise<Outcome> {
  const started = now();
  const baseUrl = item.baseFile ? `/backgrounds/${encodeURIComponent(item.baseFile)}` : item.base ? ready.get(item.base) ?? null : null;
  if (item.base && !baseUrl) {
    await deps.writeRow(item.id, { key: item.key, status: "failed", attempts: 0, reason: "Its place picture is not ready." });
    return { status: "failed" };
  }
  const candidate: PrepDestination = { kind: "candidate", file: `${item.key}.png` };
  let reference: { name: string; width: number; height: number } | null = null;
  let problems: string[] = [];
  for (let attempt = 0; attempt < PREP_MAX_ATTEMPTS; attempt += 1) {
    if (signal.aborted || !deps.stillOwned()) return { status: "stopped" };
    if (!(await deps.writeRow(item.id, { key: item.key, status: "running", attempts: attempt + 1 }))) return { status: "stopped" };
    if (baseUrl && !reference) reference = await deps.reference(baseUrl, signal);
    const size = item.flow === "focus" ? FOCUS_SIZE : PLACE_SIZE;
    const graph = reference ? editImageGraph(deps.models, reference.name, item.prompt, item.key, keepSize(reference), attempt)
      : textToImageGraph(deps.models, item.prompt, item.key, size, attempt);
    const rendered = await deps.render(item.key, graph, candidate, signal);
    if (signal.aborted || !deps.stillOwned()) return { status: "stopped" };
    if (!rendered.ok) {
      await deps.writeRow(item.id, { key: item.key, status: "failed", attempts: attempt + 1, reason: rendered.reason, ms: now() - started });
      return { status: "failed" };
    }
    const verdict = await deps.critic(item, rendered.url, baseUrl, signal);
    if (!deps.stillOwned()) return { status: "stopped" };
    if (verdict.ok) {
      const placed = await deps.promote(candidate, destinationFor(item));
      if (!placed.ok) {
        await deps.writeRow(item.id, { key: item.key, status: "failed", attempts: attempt + 1, reason: placed.reason, ms: now() - started });
        return { status: "failed" };
      }
      await deps.writeRow(item.id, { key: item.key, status: "done", attempts: attempt + 1, file: item.file, sha256: placed.sha256, ms: now() - started,
        ...(verdict.rated ? {} : { reason: "Not checked by the picture critic." }) });
      return { status: "done", url: placed.url };
    }
    problems = verdict.problems;
  }
  const reason = problems.join("; ").slice(0, 300) || "The critic refused it.";
  await deps.writeRow(item.id, { key: item.key, status: "rejected", attempts: PREP_MAX_ATTEMPTS, file: candidate.file, reason, ms: now() - started });
  return { status: "rejected" };
}
