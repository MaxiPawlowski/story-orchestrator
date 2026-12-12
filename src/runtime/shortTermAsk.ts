import { acceptCompaction, fullSummary, type CompactionCandidate } from "@memory/compactionGate";
import { judgeSummary, retryNames } from "@memory/summaryGuard";
import type { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { maxTokensFor } from "@extraction/callBudget";
import { BLOCK_OVERHEAD_TOKENS } from "@memory/budget";
import { askReply, type ModelCall } from "@extraction/modelRoute";
import { stripChannelNoise } from "@extraction/parse";
import { shorterRetry, type SummaryRetry } from "@memory/summaryRetry";
import type { RunGuard } from "./runToken";
import type { ShortTermVerdict } from "./shortTermVerdict";

export function shortTermVerdict(memory: Pick<MemoryCoordinator, "chapters" | "getEntities">, candidate: CompactionCandidate, aged = false): ShortTermVerdict {
  const accepted = acceptCompaction(candidate);
  if (!accepted.ok) return accepted;
  const state = memory.chapters.host.memory();
  return judgeSummary({ ...state, chapters: state.chapters ?? [] }, memory.getEntities(), candidate.summary, candidate.previous, candidate.window, aged);
}

export interface ShortTermAsk {
  model: ModelCall;
  memory: Pick<MemoryCoordinator, "chapters" | "getEntities" | "injector">;
  previous: string | null;
  fit: { text: string; tokens: number };
  run: Pick<RunGuard, "signal" | "stillOwns">;
  build: (previous: string | null, recent: string, retry: SummaryRetry | null) => string;
  count: (text: string) => number;
  aged?: boolean;
}

export interface ShortTermDraft {
  text: string;
  cut: string | null;
  finish: string;
}

export interface RetryPolicy {
  budgetTokens: number;
  resting: (text: string) => string;
  shorter: boolean;
}

export function shortTermRetry(verdict: ShortTermVerdict, draft: ShortTermDraft, { budgetTokens, resting, shorter }: RetryPolicy): SummaryRetry | null {
  if (verdict.ok) return null;
  if ("names" in verdict) {
    const names = retryNames(verdict.names, resting);
    return names.length ? { kind: "keep", names } : null;
  }
  if (!shorter) return null;
  if (verdict.reason === "longer-than-inputs" || verdict.reason === "over-budget") return shorterRetry({ budgetTokens, draft: draft.text });
  return verdict.reason === "empty" && draft.finish === "length" ? shorterRetry({ budgetTokens, draft: draft.cut }) : null;
}

export const blockRoom = (budgets: Partial<Record<string, number>> | undefined): number => {
  const budget = budgets?.short_term;
  return typeof budget === "number" && Number.isFinite(budget) ? Math.max(1, budget - BLOCK_OVERHEAD_TOKENS) : Number.POSITIVE_INFINITY;
};

export async function askShortTerm({ model, memory, previous, fit, run, build, count, aged = false }: ShortTermAsk):
  Promise<{ summary: string; verdict: ShortTermVerdict; retried: boolean; retry?: SummaryRetry["kind"] } | null> {
  const maxTokens = maxTokensFor("shortTerm", fit.tokens);
  const settings = memory.chapters.host.memory().settings;
  const budgetTokens = Math.min(maxTokens, blockRoom(settings?.tierTokenBudgets));
  const ask = async (retry: SummaryRetry | null): Promise<ShortTermDraft | null> => {
    const reply = await askReply(model, build(previous, fit.text, retry), { role: "synthesis", pass: "shortTerm", maxTokens, signal: run.signal, refuseIncomplete: true });
    return run.stillOwns() ? { text: stripChannelNoise(reply.text), cut: reply.cut ?? null, finish: reply.finish } : null;
  };
  const full = fullSummary(previous, budgetTokens, count);
  const judge = (summary: string, lenient = aged) => shortTermVerdict(memory, { summary, previous, window: fit.text, budgetTokens, count }, lenient);
  const first = await ask(null);
  if (first === null) return null;
  const verdict = judge(first.text);
  const shorter = settings?.shorterRetry !== false;
  const retry = shortTermRetry(verdict, first, { budgetTokens, resting: (text) => memory.injector.restingLines(text), shorter });
  if (!retry) return { summary: first.text, verdict: verdict.ok || !full ? verdict : judge(first.text, true), retried: false };
  const second = await ask(retry);
  return second === null ? null : { summary: second.text, verdict: judge(second.text, aged || full), retried: true, retry: retry.kind };
}
