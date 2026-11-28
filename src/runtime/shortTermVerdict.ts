import { acceptCompaction, type CompactionCandidate, type CompactionRefusal } from "@memory/compactionGate";
export { CompactionAttempts, compactionKey } from "@memory/compactionGate";
import { judgeSummary, retryNames, type SummaryGuardVerdict } from "@memory/summaryGuard";
import type { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { maxTokensFor } from "@extraction/callBudget";
import { askText, type ModelCall } from "@extraction/modelRoute";
import { stripChannelNoise } from "@extraction/parse";
import type { RunGuard } from "./runToken";

export type ShortTermVerdict = SummaryGuardVerdict | { ok: false; reason: CompactionRefusal };

export function shortTermVerdict(memory: Pick<MemoryCoordinator, "chapters" | "getEntities">, candidate: CompactionCandidate): ShortTermVerdict {
  const accepted = acceptCompaction(candidate);
  if (!accepted.ok) return accepted;
  const state = memory.chapters.host.memory();
  return judgeSummary({ ...state, chapters: state.chapters ?? [] }, memory.getEntities(), candidate.summary, candidate.previous, candidate.window);
}

export interface ShortTermAsk {
  model: ModelCall;
  memory: Pick<MemoryCoordinator, "chapters" | "getEntities" | "injector">;
  previous: string | null;
  fit: { text: string; tokens: number };
  run: Pick<RunGuard, "signal" | "stillOwns">;
  build: (previous: string | null, recent: string, keep: readonly string[]) => string;
  count: (text: string) => number;
}

export async function askShortTerm({ model, memory, previous, fit, run, build, count }: ShortTermAsk): Promise<{ summary: string; verdict: ShortTermVerdict; retried: boolean } | null> {
  const maxTokens = maxTokensFor("shortTerm", fit.tokens);
  const ask = async (keep: readonly string[]) => {
    const text = stripChannelNoise(await askText(model, build(previous, fit.text, keep), { role: "synthesis", pass: "shortTerm", maxTokens, signal: run.signal, refuseIncomplete: true }));
    return run.stillOwns() ? text : null;
  };
  const judge = (summary: string) => shortTermVerdict(memory, { summary, previous, window: fit.text, budgetTokens: maxTokens, count });
  const resting = (text: string) => memory.injector.restingLines(text);
  const first = await ask([]);
  if (first === null) return null;
  const verdict = judge(first);
  const keep = !verdict.ok && "names" in verdict ? retryNames(verdict.names, resting) : [];
  if (!keep.length) return { summary: first, verdict, retried: false };
  const second = await ask(keep);
  return second === null ? null : { summary: second, verdict: judge(second), retried: true };
}
