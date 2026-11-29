import { NO_PLAYER_LINE, TraceRing, toSpan, turnIdOf, turnRevision, type SpanInput, type TraceProjection, type TraceSpan, type TurnMark, type TurnStamp } from "./turnTrace";

export const TRACE_PROJECTED_TURNS = 5;
const CHAT_LIMIT = 12;
const NO_CHAT = "";

type OpenSpan = Omit<SpanInput, "endedAt" | "spanId" | "chatId" | "turnId" | "cause" | "outcome"> & Partial<TurnStamp> & { chatId?: string | null };
export type SpanEnd = { outcome: string; endedAt?: number } & Partial<Pick<TraceSpan, "tokens" | "firstTokenMs" | "name" | "queueMs">>;

export class TraceLog {
  private rings = new Map<string, TraceRing>();
  private current = new Map<string, TurnMark>();
  private chat: () => string | null = () => null;
  private sequence = 0;
  private version = 0;
  private cached: { key: string; view: TraceProjection } | null = null;
  private parents: string[] = [];

  attach(chat: () => string | null): () => void {
    this.chat = chat;
    return () => { if (this.chat === chat) this.chat = () => null; };
  }

  openChat(): string | null {
    return this.chat();
  }

  playerSent(chatId: string | null, messageId: number, row: { mes?: unknown; swipe_id?: unknown } | undefined, at = Date.now()): string | null {
    if (!chatId) return null;
    const turn: TurnMark = { turnId: turnIdOf({ chatId, messageId, revision: turnRevision(row) }), chatId, messageId, startedAt: at };
    this.current.set(chatId, turn);
    this.ring(chatId).mark(turn);
    this.version += 1;
    return turn.turnId;
  }

  turnFor(chatId?: string | null, authorCause?: string): TurnStamp {
    if (authorCause) return { turnId: null, cause: authorCause };
    const turn = this.current.get(chatId ?? this.chat() ?? NO_CHAT);
    return turn ? { turnId: turn.turnId } : { turnId: null, cause: NO_PLAYER_LINE };
  }

  spanId(): string {
    this.sequence += 1;
    return `s${this.sequence.toString(36)}`;
  }

  span(input: Omit<SpanInput, "spanId" | "chatId" | "turnId"> & Partial<Pick<SpanInput, "spanId" | "turnId">> & { chatId?: string | null }): TraceSpan {
    const chatId = input.chatId === undefined ? this.chat() : input.chatId;
    const stamp = input.turnId === undefined ? this.turnFor(chatId, input.cause) : { turnId: input.turnId, ...(input.cause ? { cause: input.cause } : {}) };
    const span = toSpan({ ...input, ...stamp, spanId: input.spanId ?? this.spanId(), chatId });
    this.ring(chatId ?? NO_CHAT).add(span);
    this.version += 1;
    return span;
  }

  begin(input: OpenSpan): { spanId: string; end: (end: SpanEnd) => TraceSpan } {
    const chatId = input.chatId === undefined ? this.chat() : input.chatId;
    const stamp = input.turnId === undefined ? this.turnFor(chatId, input.cause) : { turnId: input.turnId, ...(input.cause ? { cause: input.cause } : {}) };
    const spanId = this.spanId();
    return {
      spanId,
      end: (end) => this.span({ ...input, ...end, ...stamp, chatId, spanId, endedAt: end.endedAt ?? Date.now() }),
    };
  }

  within<T>(spanId: string, run: () => T): T {
    this.parents.push(spanId);
    try {
      return run();
    } finally {
      this.parents.pop();
    }
  }

  parentNow(): string | undefined {
    return this.parents.at(-1);
  }

  project(chatId: string | null, turns = TRACE_PROJECTED_TURNS): TraceProjection | null {
    if (!chatId) return null;
    const key = `${chatId}|${turns}|${this.version}`;
    if (this.cached?.key === key) return this.cached.view;
    const view = this.rings.get(chatId)?.project(turns) ?? { turns: [], untraced: 0 };
    this.cached = { key, view };
    return view;
  }

  dump(chatId: string | null = this.chat()): { turns: TurnMark[]; spans: TraceSpan[] } {
    return this.rings.get(chatId ?? NO_CHAT)?.all() ?? { turns: [], spans: [] };
  }

  private ring(chatId: string): TraceRing {
    const known = this.rings.get(chatId);
    if (known) return known;
    const ring = new TraceRing();
    this.rings.set(chatId, ring);
    if (this.rings.size > CHAT_LIMIT) this.rings.delete(this.rings.keys().next().value as string);
    return ring;
  }
}

export const traceLog = new TraceLog();
