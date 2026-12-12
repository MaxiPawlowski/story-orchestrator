import type { CompactionRefusal } from "@memory/compactionGate";
export { agedWindow, CompactionAttempts, compactionKey } from "@memory/compactionGate";
import type { SummaryGuardVerdict, SummaryLoss } from "@memory/summaryGuard";

export type ShortTermVerdict = SummaryGuardVerdict | { ok: false; reason: CompactionRefusal };

type Span = { from: number; to: number };

export const refusedNote = (span: Span, refusal: string): string =>
  `messages ${span.from}-${span.to}: the summary was ${refusal}; the previous short-term entry is kept`;

export const agedNote = (span: Span, anchorEnd: number, lossy: SummaryLoss): string =>
  `messages ${span.from}-${span.to}: kept after ${span.to - anchorEnd} messages without an accepted summary; the summary was ${lossy.reason}, ${lossy.dropped} names left it`;

export const fullNote = (span: Span, lossy: SummaryLoss): string =>
  `messages ${span.from}-${span.to}: kept because the previous summary was past the asked 3-5 sentences; the summary was ${lossy.reason}, ${lossy.dropped} names left it`;
