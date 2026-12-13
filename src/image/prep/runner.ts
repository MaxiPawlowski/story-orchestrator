import type { WriteResult } from "@utils/writeResult";
import type { PrepLedgerRow, PrepDestination, PreparedFile } from "@services/stHost/prepFiles";
import type { PrepItem, PrepModels } from "./demand";
import type { CriticEntry, CriticVerdict } from "./critic";
import { FOCUS_SIZE, PLACE_SIZE, editImageGraph, gradeImageGraph, gradeable, textToImageGraph } from "./graphs";

export const PREP_MAX_ATTEMPTS = 3;
export const PREP_REVIEW_IMAGES = 4;
export const PREP_GRADE_AFTER = 2;

export interface PrepProgress { done: number; total: number; current: string | null; rendered: number; skipped: number; rejected: number; failed: number; checking: number; graded: number }

export interface PrepRunnerDeps {
  items: PrepItem[];
  models: PrepModels;
  ledger: Record<string, PrepLedgerRow>;
  present: ReadonlySet<string>;
  writeRow: (id: string, row: PrepLedgerRow) => Promise<boolean>;
  render: (key: string, graph: Record<string, unknown>, dest: PrepDestination, signal: AbortSignal) => Promise<WriteResult<PreparedFile>>;
  promote: (from: PrepDestination, dest: PrepDestination) => Promise<WriteResult<PreparedFile>>;
  reference: (url: string, signal: AbortSignal) => Promise<{ name: string; width: number; height: number }>;
  critic: (entries: CriticEntry[], signal: AbortSignal) => Promise<CriticVerdict[]>;
  stillOwned: () => boolean;
  onProgress?: (progress: PrepProgress) => void;
  now?: () => number;
}

export const destinationFor = (item: PrepItem): PrepDestination => ({ kind: item.flow === "focus" ? "focus" : "background", file: item.file });

export const urlOf = (dest: PrepDestination): string => (dest.kind === "background" ? `/backgrounds/${encodeURIComponent(dest.file)}`
  : dest.kind === "focus" ? `/user/images/so-focus/${encodeURIComponent(dest.file)}` : `/user/images/so-prep-candidates/${encodeURIComponent(dest.file)}`);

export const isDone = (item: PrepItem, ledger: Record<string, PrepLedgerRow>, present: ReadonlySet<string>): boolean =>
  ledger[item.id]?.key === item.key && (ledger[item.id]?.status === "done" || ledger[item.id]?.status === "graded") && present.has(item.file.toLowerCase());

const MAX_EDGE = 2048;

export const keepSize = (size: { width: number; height: number }): { width: number; height: number } => {
  const scale = Math.min(1, MAX_EDGE / Math.max(size.width, size.height));
  return { width: Math.max(64, Math.round((size.width * scale) / 8) * 8), height: Math.max(64, Math.round((size.height * scale) / 8) * 8) };
};

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 300);

export async function runPrep(deps: PrepRunnerDeps, signal: AbortSignal): Promise<PrepProgress> {
  const now = deps.now ?? Date.now;
  const progress: PrepProgress = { done: 0, total: deps.items.length, current: null, rendered: 0, skipped: 0, rejected: 0, failed: 0, checking: 0, graded: 0 };
  const report = () => deps.onProgress?.({ ...progress });
  const live = () => !signal.aborted && deps.stillOwned();
  let chain: Promise<unknown> = Promise.resolve();
  const write = (id: string, row: PrepLedgerRow): Promise<boolean> => {
    const next = chain.then(() => deps.writeRow(id, row));
    chain = next.catch(() => false);
    return next;
  };
  const ready = new Map<string, string>();
  const order = new Map(deps.items.map((item, index) => [item.id, index]));
  const references = new Map<string, { name: string; width: number; height: number }>();
  const started = new Map<string, number>();
  const problems = new Map<string, string[]>();
  let pending: PrepItem[] = [];
  for (const item of deps.items) {
    if (!isDone(item, deps.ledger, deps.present)) { pending.push(item); continue; }
    ready.set(item.id, urlOf(destinationFor(item)));
    progress.skipped += 1;
    progress.done += 1;
  }
  report();
  const settle = async (item: PrepItem, row: PrepLedgerRow, field: "failed" | "rejected") => {
    await write(item.id, { ...row, ms: now() - (started.get(item.id) ?? now()) });
    progress[field] += 1;
    progress.done += 1;
  };
  for (let attempt = 0; attempt < PREP_MAX_ATTEMPTS && pending.length > 0 && live(); attempt += 1) {
    const last = attempt === PREP_MAX_ATTEMPTS - 1;
    const retry: PrepItem[] = [];
    const reviews: Array<Promise<void>> = [];
    let batch: Array<CriticEntry & { candidate: PrepDestination }> = [];
    const review = async (entries: Array<CriticEntry & { candidate: PrepDestination }>) => {
      const verdicts = await deps.critic(entries.map(({ item, candidateUrl, baseUrl }) => ({ item, candidateUrl, baseUrl })), signal);
      for (const [index, entry] of entries.entries()) {
        progress.checking -= 1;
        if (!live()) return;
        const verdict = verdicts[index];
        if (verdict?.ok) {
          const placed = await deps.promote(entry.candidate, destinationFor(entry.item));
          if (!placed.ok) { await settle(entry.item, { key: entry.item.key, status: "failed", attempts: attempt + 1, reason: placed.reason }, "failed"); continue; }
          await write(entry.item.id, { key: entry.item.key, status: "done", attempts: attempt + 1, file: entry.item.file, sha256: placed.sha256,
            ms: now() - (started.get(entry.item.id) ?? now()), ...(verdict.rated ? {} : { reason: "Not checked by the picture critic." }) });
          ready.set(entry.item.id, placed.url);
          progress.rendered += 1;
          progress.done += 1;
        } else if (attempt + 1 >= PREP_GRADE_AFTER && gradeable(entry.item.variant) && entry.baseUrl) {
          const refused = (verdict?.problems ?? []).join("; ");
          try {
            const reference = references.get(entry.item.id) ?? await deps.reference(entry.baseUrl, signal);
            const graded = await deps.render(entry.item.key, gradeImageGraph(reference, entry.item.variant, entry.item.key), entry.candidate, signal);
            const placed = graded.ok ? await deps.promote(entry.candidate, destinationFor(entry.item)) : graded;
            if (!live()) return;
            if (!placed.ok) { await settle(entry.item, { key: entry.item.key, status: "failed", attempts: attempt + 1, reason: placed.reason }, "failed"); continue; }
            await write(entry.item.id, { key: entry.item.key, status: "graded", attempts: attempt + 1, file: entry.item.file, sha256: placed.sha256,
              ms: now() - (started.get(entry.item.id) ?? now()), reason: `Colour-graded from the original after ${attempt + 1} refused edits: ${refused}`.slice(0, 300) });
            ready.set(entry.item.id, placed.url);
            progress.graded += 1;
            progress.done += 1;
          } catch (error) {
            if (!live()) return;
            await settle(entry.item, { key: entry.item.key, status: "failed", attempts: attempt + 1, reason: reasonOf(error) }, "failed");
          }
        } else if (last) {
          await settle(entry.item, { key: entry.item.key, status: "rejected", attempts: PREP_MAX_ATTEMPTS, file: entry.candidate.file,
            reason: (verdict?.problems ?? problems.get(entry.item.id) ?? []).join("; ").slice(0, 300) || "The critic refused it." }, "rejected");
        } else {
          problems.set(entry.item.id, verdict?.problems ?? []);
          retry.push(entry.item);
        }
        report();
      }
    };
    const flush = () => {
      if (batch.length === 0) return;
      const entries = batch;
      batch = [];
      reviews.push(review(entries).catch(async (error: unknown) => {
        progress.checking -= entries.length;
        for (const entry of entries) if (live()) await settle(entry.item, { key: entry.item.key, status: "failed", attempts: attempt + 1, reason: reasonOf(error) }, "failed");
      }));
    };
    for (const item of pending) {
      if (!live()) break;
      progress.current = item.label;
      report();
      started.set(item.id, started.get(item.id) ?? now());
      let baseUrl = item.baseFile ? `/backgrounds/${encodeURIComponent(item.baseFile)}` : item.base ? ready.get(item.base) ?? null : null;
      if (item.base && !baseUrl && !item.baseFile) {
        flush();
        await Promise.all(reviews);
        baseUrl = ready.get(item.base) ?? null;
      }
      if (item.base && !baseUrl) {
        if (last) await settle(item, { key: item.key, status: "failed", attempts: attempt, reason: "Its place picture is not ready." }, "failed");
        else retry.push(item);
        continue;
      }
      try {
        if (!(await write(item.id, { key: item.key, status: "running", attempts: attempt + 1 }))) break;
        let reference = references.get(item.id) ?? null;
        if (baseUrl && !reference) { reference = await deps.reference(baseUrl, signal); references.set(item.id, reference); }
        const graph = reference ? editImageGraph(deps.models, reference.name, item.prompt, item.key, keepSize(reference), attempt)
          : textToImageGraph(deps.models, item.prompt, item.key, item.flow === "focus" ? FOCUS_SIZE : PLACE_SIZE, attempt);
        const candidate: PrepDestination = { kind: "candidate", file: `${item.key}.png` };
        const rendered = await deps.render(item.key, graph, candidate, signal);
        if (!live()) break;
        if (!rendered.ok) { await settle(item, { key: item.key, status: "failed", attempts: attempt + 1, reason: rendered.reason }, "failed"); continue; }
        const images = (entry: { baseUrl: string | null }) => (entry.baseUrl ? 2 : 1);
        if (batch.reduce((sum, entry) => sum + images(entry), 0) + images({ baseUrl }) > PREP_REVIEW_IMAGES) flush();
        batch.push({ item, candidateUrl: rendered.url, baseUrl, candidate });
        progress.checking += 1;
      } catch (error) {
        if (!live()) break;
        await settle(item, { key: item.key, status: "failed", attempts: attempt + 1, reason: reasonOf(error) }, "failed");
      }
    }
    if (live()) flush();
    await Promise.all(reviews);
    pending = retry.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }
  await chain;
  progress.current = null;
  progress.checking = 0;
  report();
  return progress;
}
