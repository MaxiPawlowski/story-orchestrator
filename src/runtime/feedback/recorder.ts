import { fnv1a } from "@utils/fnv";
import { isRecord } from "@utils/guards";
import { parseTurnId, type TraceSpan, type TurnMark } from "../turnTrace";
import { exportTrace } from "../turnTraceView";
import { editShare } from "./editShare";
import { appendFeedbackRow, appendFlagCase, type FeedbackEvent, type FeedbackLedger, type FeedbackRow, type FlagCase } from "./ledger";

export const CASE_SPAN_LIMIT = 400;
const CASE_CAPTURE_LIMIT = 3;
const NOT_A_SWITCH: ReadonlySet<string> = new Set(["help"]);

export interface BuiltRow {
  row: FeedbackRow;
  off: string[];
}

export const switchesOff = (settings: unknown, prefix = ""): string[] => {
  if (!isRecord(settings)) return [];
  return Object.entries(settings).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (!prefix && NOT_A_SWITCH.has(key)) return [];
    if (value === false) return [path];
    return isRecord(value) ? switchesOff(value, path) : [];
  }).sort();
};

export const settingsHashOf = (off: readonly string[]): string => fnv1a(off.join(","));

export function buildRow(event: FeedbackEvent & { caseId?: string }, settings: unknown): BuiltRow {
  const off = switchesOff(settings);
  const row: FeedbackRow = {
    kind: event.kind, at: event.at, turnId: event.stamp.turnId, ...(event.stamp.cause ? { cause: event.stamp.cause } : {}),
    messageId: event.messageId, boundary: event.place.boundary, checkpoint: event.place.checkpoint, route: event.place.route, settings: settingsHashOf(off),
    ...(event.member ? { member: event.member } : {}),
    ...(event.line ? { line: event.line } : {}),
    ...(event.swipe !== undefined ? { swipe: event.swipe } : {}),
    ...(event.swipes !== undefined ? { swipes: event.swipes } : {}),
    ...(event.generated !== undefined ? { generated: event.generated } : {}),
    ...(event.kind === "edit" ? { share: editShare(event.before ?? null, event.after ?? "") } : {}),
    ...(event.editor ? { editor: event.editor } : {}),
    ...(event.count !== undefined ? { count: event.count } : {}),
    ...(event.note ? { note: event.note } : {}),
    ...(event.by ? { by: event.by } : {}),
    ...(event.caseId ? { caseId: event.caseId } : {}),
  };
  return { row, off };
}

const capturedFor = (captures: readonly unknown[], from: number): unknown[] => {
  const own = captures.filter((capture) => isRecord(capture) && typeof capture.messageId === "number" && capture.messageId >= from);
  return (own.length ? own : captures).slice(0, CASE_CAPTURE_LIMIT);
};

const asTrace = (dump: { turns: unknown[]; spans: unknown[] }): { turns: TurnMark[]; spans: TraceSpan[] } => ({
  turns: dump.turns.filter((turn): turn is TurnMark => isRecord(turn) && typeof turn.turnId === "string"),
  spans: dump.spans.filter((span): span is TraceSpan => isRecord(span) && typeof span.spanId === "string"),
});

export interface CaseSources {
  dump: { turns: unknown[]; spans: unknown[] };
  captures: unknown[];
}

export function freezeCase(event: FeedbackEvent & { note?: string; by?: "player" | "author" }, settings: unknown, sources: CaseSources): FlagCase {
  const off = switchesOff(settings);
  const turnId = event.stamp.turnId;
  const turn = turnId ? exportTrace(asTrace(sources.dump), event.chatId, turnId).turns[0] ?? null : null;
  const trace = turn ? { ...turn, spans: turn.spans.slice(-CASE_SPAN_LIMIT), droppedSpans: Math.max(0, turn.spans.length - CASE_SPAN_LIMIT) } : null;
  const from = turnId ? parseTurnId(turnId)?.messageId ?? event.messageId : event.messageId;
  return {
    id: `case-${fnv1a(`${event.chatId}|${event.at}|${event.messageId}`)}`, by: event.by ?? "player", at: event.at, note: event.note ?? "", turnId,
    chatId: event.chatId, storyId: event.place.storyId, checkpoint: event.place.checkpoint, boundary: event.place.boundary, messageId: event.messageId,
    settings: settingsHashOf(off), off, trace, storyBlocks: capturedFor(sources.captures, from),
  };
}

export const FEEDBACK_IMPL = {
  buildRow,
  freezeCase,
  withRow: (ledger: FeedbackLedger | undefined, built: BuiltRow): FeedbackLedger => appendFeedbackRow(ledger, built.row, built.off),
  withCase: (ledger: FeedbackLedger | undefined, flagCase: FlagCase): FeedbackLedger => appendFlagCase(ledger, flagCase),
};
