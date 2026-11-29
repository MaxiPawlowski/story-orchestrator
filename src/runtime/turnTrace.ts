import { fnv1a } from "@utils/fnv";

export const SPAN_KINDS = ["reply", "judge", "model-call", "boundary-work", "read", "effect", "image"] as const;
export type SpanKind = (typeof SPAN_KINDS)[number];

export const TRACE_SPAN_LIMIT = 2000;
export const TRACE_TURN_LIMIT = 200;
export const NO_PLAYER_LINE = "no player line in this chat since the page loaded";

export interface SpanTokens {
  input: number | null;
  output: number | null;
}

export interface TurnStamp {
  turnId: string | null;
  cause?: string;
}

export interface TraceSpan extends TurnStamp {
  spanId: string;
  parent?: string;
  chatId: string | null;
  kind: SpanKind;
  name: string;
  route?: string | null;
  startedAt: number;
  endedAt: number;
  ms: number;
  queueMs?: number;
  firstTokenMs?: number;
  tokens: SpanTokens;
  outcome: string;
}

export interface TurnMark {
  turnId: string;
  chatId: string;
  messageId: number;
  startedAt: number;
}

export interface TurnRef {
  chatId: string;
  messageId: number;
  revision: string;
}

export interface TurnTrace extends TurnMark {
  spans: TraceSpan[];
}

export interface TraceProjection {
  turns: TurnTrace[];
  untraced: number;
}

export const NO_TOKENS: SpanTokens = Object.freeze({ input: null, output: null });

export const turnRevision = (row: { mes?: unknown; swipe_id?: unknown } | null | undefined): string =>
  `${typeof row?.swipe_id === "number" ? row.swipe_id : 0}.${fnv1a(typeof row?.mes === "string" ? row.mes : "")}`;

export const turnIdOf = (ref: TurnRef): string => `${ref.chatId}:${ref.messageId}:${ref.revision}`;

export const parseTurnId = (turnId: string): TurnRef | null => {
  const last = turnId.lastIndexOf(":");
  const middle = last > 0 ? turnId.lastIndexOf(":", last - 1) : -1;
  if (middle <= 0) return null;
  const messageId = Number(turnId.slice(middle + 1, last));
  if (!Number.isInteger(messageId) || messageId < 0) return null;
  return { chatId: turnId.slice(0, middle), messageId, revision: turnId.slice(last + 1) };
};

export type SpanInput = Omit<TraceSpan, "ms" | "tokens"> & { tokens?: SpanTokens };

export const toSpan = (input: SpanInput): TraceSpan => {
  const endedAt = Math.max(input.startedAt, input.endedAt);
  return { ...input, endedAt, ms: endedAt - input.startedAt, tokens: input.tokens ?? NO_TOKENS };
};

export class TraceRing {
  private spans: TraceSpan[] = [];
  private turns: TurnMark[] = [];

  constructor(private readonly spanLimit = TRACE_SPAN_LIMIT, private readonly turnLimit = TRACE_TURN_LIMIT) {}

  add(span: TraceSpan): void {
    this.spans.push(span);
    if (this.spans.length > this.spanLimit) this.spans.splice(0, this.spans.length - this.spanLimit);
  }

  mark(turn: TurnMark): void {
    if (this.turns.some((known) => known.turnId === turn.turnId)) return;
    this.turns.push(turn);
    if (this.turns.length > this.turnLimit) this.turns.splice(0, this.turns.length - this.turnLimit);
  }

  all(): { turns: TurnMark[]; spans: TraceSpan[] } {
    return { turns: [...this.turns], spans: [...this.spans] };
  }

  project(count: number): TraceProjection {
    const turns = this.turns.slice(-count);
    const wanted = new Set(turns.map((turn) => turn.turnId));
    const byTurn = new Map<string, TraceSpan[]>();
    let untraced = 0;
    for (const span of this.spans) {
      if (span.turnId === null) untraced += 1;
      else if (wanted.has(span.turnId)) byTurn.set(span.turnId, [...(byTurn.get(span.turnId) ?? []), span]);
    }
    return { turns: turns.map((turn) => ({ ...turn, spans: byTurn.get(turn.turnId) ?? [] })), untraced };
  }
}
