import type { SpanKind, TraceSpan, TurnMark, TurnTrace } from "./turnTrace";

export const CRITICAL_SLACK_MS = 25;
export const TRACE_EXPORT_VERSION = 1;

export interface TurnTotals {
  wallMs: number;
  firstReplyMs: number | null;
  replies: number;
  judgeCalls: number;
  modelCalls: number;
  tokens: { input: number; output: number; unknown: number };
}

export interface TurnSummary extends TurnTotals {
  turnId: string;
  startedAt: number;
  critical: string[];
  criticalMs: number;
  share: Partial<Record<SpanKind | "untraced", number>>;
}

const replyEnd = (span: TraceSpan): number => (span.firstTokenMs === undefined ? span.endedAt : span.startedAt + span.firstTokenMs);

const isContainer = (span: TraceSpan, spans: readonly TraceSpan[]): boolean => spans.some((other) => other.parent === span.spanId);

export function criticalPath(turn: TurnTrace): TraceSpan[] {
  const spans = turn.spans.filter((span) => span.startedAt >= turn.startedAt - CRITICAL_SLACK_MS && !isContainer(span, turn.spans));
  const replies = spans.filter((span) => span.kind === "reply");
  const pool = replies.length ? replies : spans;
  let current = pool.reduce<TraceSpan | null>((latest, span) => (!latest || span.endedAt > latest.endedAt ? span : latest), null);
  const path: TraceSpan[] = [];
  const used = new Set<string>();
  while (current && !used.has(current.spanId)) {
    path.unshift(current);
    used.add(current.spanId);
    const cursor = current.startedAt + CRITICAL_SLACK_MS;
    current = spans.filter((span) => !used.has(span.spanId) && span.endedAt <= cursor && span.endedAt >= turn.startedAt)
      .reduce<TraceSpan | null>((latest, span) => (!latest || span.endedAt > latest.endedAt ? span : latest), null);
  }
  return path;
}

export function turnTotals(turn: TurnTrace): TurnTotals {
  const replies = turn.spans.filter((span) => span.kind === "reply").sort((left, right) => left.startedAt - right.startedAt);
  const lastEnd = turn.spans.reduce((latest, span) => Math.max(latest, span.endedAt), turn.startedAt);
  const replyEnds = replies.map((span) => span.endedAt);
  const tokens = { input: 0, output: 0, unknown: 0 };
  for (const span of turn.spans) {
    if (span.kind !== "judge" && span.kind !== "model-call") continue;
    if (span.tokens.input === null && span.tokens.output === null) tokens.unknown += 1;
    tokens.input += span.tokens.input ?? 0;
    tokens.output += span.tokens.output ?? 0;
  }
  return {
    wallMs: (replyEnds.length ? Math.max(...replyEnds) : lastEnd) - turn.startedAt,
    firstReplyMs: replies.length ? replyEnd(replies[0]) - turn.startedAt : null,
    replies: replies.length,
    judgeCalls: turn.spans.filter((span) => span.kind === "judge").length,
    modelCalls: turn.spans.filter((span) => span.kind === "model-call").length,
    tokens,
  };
}

export function summarizeTurn(turn: TurnTrace): TurnSummary {
  const totals = turnTotals(turn);
  const path = criticalPath(turn);
  const share: TurnSummary["share"] = {};
  const criticalMs = path.reduce((sum, span) => sum + span.ms, 0);
  if (totals.wallMs > 0) {
    for (const span of path) share[span.kind] = (share[span.kind] ?? 0) + span.ms / totals.wallMs;
    share.untraced = Math.max(0, 1 - criticalMs / totals.wallMs);
  }
  return { ...totals, turnId: turn.turnId, startedAt: turn.startedAt, critical: path.map((span) => span.spanId), criticalMs, share };
}

export const IMAGE_REPLY_WINDOW_MS = 120_000;

export interface ImageReplyRow {
  imageSpanId: string;
  replySpanId: string;
  imageOutcome: string;
  afterImageMs: number;
  ttftMs: number | null;
}

export interface ImageReplyMetric {
  rows: ImageReplyRow[];
  medianAfterImageMs: number | null;
  medianOtherMs: number | null;
}

const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export function imageReplyTtft(spans: readonly TraceSpan[], windowMs = IMAGE_REPLY_WINDOW_MS): ImageReplyMetric {
  const replies = spans.filter((span) => span.kind === "reply").sort((left, right) => left.startedAt - right.startedAt);
  const rows = spans.filter((span) => span.kind === "image" && span.outcome !== "skipped").flatMap((image): ImageReplyRow[] => {
    const reply = replies.find((span) => span.chatId === image.chatId && span.startedAt >= image.startedAt && span.startedAt - image.endedAt <= windowMs);
    return reply ? [{ imageSpanId: image.spanId, replySpanId: reply.spanId, imageOutcome: image.outcome, afterImageMs: reply.startedAt - image.endedAt, ttftMs: reply.firstTokenMs ?? null }] : [];
  });
  const after = new Set(rows.map((row) => row.replySpanId));
  const ttft = (span: TraceSpan) => (span.firstTokenMs === undefined ? [] : [span.firstTokenMs]);
  return {
    rows,
    medianAfterImageMs: median(rows.flatMap((row) => (row.ttftMs === null ? [] : [row.ttftMs]))),
    medianOtherMs: median(replies.filter((span) => !after.has(span.spanId)).flatMap(ttft)),
  };
}

export interface TraceExport {
  version: number;
  chatId: string | null;
  turns: Array<TurnTrace & { summary: TurnSummary }>;
  untraced: TraceSpan[];
  imageReplies: ImageReplyMetric;
}

export function exportTrace(dump: { turns: TurnMark[]; spans: TraceSpan[] }, chatId: string | null, turnId?: string): TraceExport {
  const marks = turnId ? dump.turns.filter((turn) => turn.turnId === turnId) : dump.turns;
  const turns = marks.map((mark) => {
    const trace: TurnTrace = { ...mark, spans: dump.spans.filter((span) => span.turnId === mark.turnId) };
    return { ...trace, summary: summarizeTurn(trace) };
  });
  return { version: TRACE_EXPORT_VERSION, chatId, turns, untraced: turnId ? [] : dump.spans.filter((span) => span.turnId === null), imageReplies: imageReplyTtft(dump.spans) };
}
