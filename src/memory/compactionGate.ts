import { fnv1a } from "@runtime/hash";
import { SHORT_TERM_COMPACTION_MESSAGES } from "@constants/defaults";

export type CompactionRefusal = "empty" | "too-short" | "longer-than-inputs" | "over-budget";

export const SUMMARY_MIN_WORDS = 4;
export const SHORT_TERM_AGED_MESSAGES = 3 * SHORT_TERM_COMPACTION_MESSAGES;

export const agedWindow = (anchorEnd: number, to: number): boolean => to - anchorEnd >= SHORT_TERM_AGED_MESSAGES;

export const SHORT_TERM_MAX_SENTENCES = 5;
export const FULL_ROOM_SHARE = 0.75;

const sentenceCount = (text: string): number => text.trim().split(/(?<=[.!?]["'’”)\]]?)\s+/).filter(Boolean).length;

export const fullSummary = (previous: string | null, budgetTokens: number, count: (text: string) => number): boolean => {
  const text = previous?.trim() ?? "";
  return Boolean(text) && (sentenceCount(text) > SHORT_TERM_MAX_SENTENCES || (Number.isFinite(budgetTokens) && count(text) >= budgetTokens * FULL_ROOM_SHARE));
};

export interface CompactionCandidate {
  summary: string;
  previous: string | null;
  window: string;
  budgetTokens: number;
  count: (text: string) => number;
}

export const acceptCompaction = ({ summary, previous, window, budgetTokens, count }: CompactionCandidate): { ok: true } | { ok: false; reason: CompactionRefusal } => {
  const text = summary.trim();
  if (!text) return { ok: false, reason: "empty" };
  if (text.split(/\s+/).length < SUMMARY_MIN_WORDS) return { ok: false, reason: "too-short" };
  if (text.length >= (previous?.trim().length ?? 0) + window.trim().length) return { ok: false, reason: "longer-than-inputs" };
  if (count(text) > budgetTokens) return { ok: false, reason: "over-budget" };
  return { ok: true };
};

export const compactionKey = (window: { from: number; to: number }, previousId: string | null, input: string): string =>
  `${window.from}-${window.to}|${previousId ?? ""}|${fnv1a(input)}`;

const RETRIES = 1;

export class CompactionAttempts {
  private readonly refusals = new Map<string, number>();
  private readonly anchors = new Map<string, { refusals: number; to: number }>();

  admits(key: string): boolean {
    return (this.refusals.get(key) ?? 0) <= RETRIES;
  }

  waits(anchor: string, to: number): boolean {
    const held = this.anchors.get(anchor);
    return Boolean(held && held.refusals > RETRIES && to >= held.to && to - held.to < SHORT_TERM_COMPACTION_MESSAGES);
  }

  refused(key: string, exhausted = false, anchor?: string, to?: number) {
    this.refusals.set(key, exhausted ? RETRIES + 1 : (this.refusals.get(key) ?? 0) + 1);
    if (this.refusals.size > 32) this.refusals.delete(this.refusals.keys().next().value as string);
    if (anchor === undefined || to === undefined) return;
    this.anchors.set(anchor, { refusals: (this.anchors.get(anchor)?.refusals ?? 0) + (exhausted ? RETRIES + 1 : 1), to });
    if (this.anchors.size > 8) this.anchors.delete(this.anchors.keys().next().value as string);
  }

  accepted(key: string, anchor?: string) {
    this.refusals.delete(key);
    if (anchor !== undefined) this.anchors.delete(anchor);
  }
}
