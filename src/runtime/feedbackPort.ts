import type { RunOwnership, RunToken, TokenCheck } from "./runToken";
import type { TurnStamp } from "./turnTrace";
import type { FeedbackEvent, FeedbackKind, FeedbackLedger, FeedbackPlace } from "./feedback/ledger";
import type { FEEDBACK_IMPL } from "./feedback/recorder";

export interface FeedbackPortDeps {
  on: () => boolean;
  ownership: RunOwnership;
  chatId: () => string | null;
  chat: () => readonly unknown[];
  turn: (chatId: string) => TurnStamp;
  place: () => FeedbackPlace;
  settings: () => unknown;
  store: (change: (ledger: FeedbackLedger | undefined) => FeedbackLedger) => void;
  traceDump: (chatId: string) => { turns: unknown[]; spans: unknown[] };
  captures: () => unknown[];
  defer?: (run: () => void) => void;
  now?: () => number;
  impl?: () => Promise<FeedbackImpl>;
}

export type FeedbackMutation = "swipe" | "edit" | "delete" | "update";
export type AutomaticMutation = "swipe" | "delete";

export const AUTOMATIC_MARK_MS = 10000;

type FeedbackImpl = typeof FEEDBACK_IMPL;
type ChatRow = { mes?: unknown; is_user?: unknown; is_system?: unknown; name?: unknown; swipes?: unknown; swipe_id?: unknown };

const TEXT_LIMIT = 64;

const loadImpl = async (): Promise<FeedbackImpl> => (await import("./feedback/recorder")).FEEDBACK_IMPL;

const rowAt = (chat: readonly unknown[], id: number): ChatRow | null => {
  const row = chat[id];
  return row && typeof row === "object" ? row as ChatRow : null;
};

const textOf = (row: ChatRow | null): string => (typeof row?.mes === "string" ? row.mes : "");
const isReply = (row: ChatRow | null): boolean => Boolean(row) && row?.is_user !== true && row?.is_system !== true;
const swipeCount = (row: ChatRow | null): number => (Array.isArray(row?.swipes) ? row.swipes.length : 0);

export const ownsFeedback = (check: TokenCheck): boolean => check.ok || check.reason === "revision" || check.reason === "window";

export class FeedbackPort {
  private texts = new Map<number, { text: string; stamp: TurnStamp }>();
  private textsChat: string | null = null;
  private automatic: Array<{ kind: AutomaticMutation; messageId: number; until: number }> = [];

  constructor(private readonly deps: FeedbackPortDeps) {}

  expectAutomatic(kind: AutomaticMutation, messageId: number): void {
    const now = this.now();
    this.automatic = [...this.automatic.filter((mark) => mark.until > now), { kind, messageId, until: now + AUTOMATIC_MARK_MS }];
  }

  private takeAutomatic(kind: AutomaticMutation, messageId: number): { by: "auto" } | null {
    const now = this.now();
    const index = this.automatic.findIndex((mark) => mark.kind === kind && mark.messageId === messageId && mark.until > now);
    if (index < 0) return null;
    this.automatic = this.automatic.filter((_, at) => at !== index);
    return { by: "auto" };
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  reply(messageId: number): void {
    const base = this.base("reply", messageId);
    if (!base) return;
    const row = rowAt(this.deps.chat(), messageId);
    if (!isReply(row)) return;
    this.remember(messageId, textOf(row), base.stamp);
    this.emit({ ...base, ...(typeof row?.name === "string" ? { member: row.name } : {}), swipes: swipeCount(row) });
  }

  sent(messageId: number): void {
    const chat = this.deps.chat();
    const base = this.base("kept", messageId);
    if (!base) return;
    for (let id = messageId - 1; id >= 0; id -= 1) {
      const row = rowAt(chat, id);
      if (!row || row.is_user === true) break;
      if (!isReply(row)) continue;
      const stamp = this.texts.get(id)?.stamp ?? base.stamp;
      this.remember(id, textOf(row), stamp);
      const swipes = swipeCount(row);
      if (swipes > 1) this.emit({ ...base, messageId: id, stamp, swipe: typeof row.swipe_id === "number" ? row.swipe_id : 0, swipes });
    }
    this.remember(messageId, textOf(rowAt(chat, messageId)), base.stamp);
  }

  mutation(kind: FeedbackMutation, messageId: number, detail: { from: number; count?: number; browse?: boolean }): void {
    if (kind === "delete") {
      const base = this.base("delete", detail.from);
      if (!base) return;
      for (const id of [...this.texts.keys()]) if (id >= detail.from) this.texts.delete(id);
      this.emit({ ...base, count: detail.count ?? 1, ...this.takeAutomatic("delete", detail.from) });
      return;
    }
    const row = rowAt(this.deps.chat(), messageId);
    if (kind === "swipe") {
      const base = this.base("swipe", messageId);
      const swipe = typeof row?.swipe_id === "number" ? row.swipe_id : 0;
      if (base && isReply(row)) this.emit({ ...base, swipe, swipes: swipeCount(row), generated: detail.browse !== true, ...this.takeAutomatic("swipe", messageId) });
      return;
    }
    const base = this.base("edit", messageId);
    if (!base || !row) return;
    const after = textOf(row);
    const known = this.texts.get(messageId);
    const before = known?.text ?? null;
    const stamp = known?.stamp ?? base.stamp;
    this.remember(messageId, after, stamp);
    if (before === after) return;
    this.emit({ ...base, stamp, line: row.is_user === true ? "player" : "reply", editor: kind === "edit" ? "player" : "host", before, after });
  }

  generation(kind: "regenerate" | "empty-send"): void {
    const chat = this.deps.chat();
    const base = this.base(kind, Math.max(0, chat.length - 1));
    if (base) this.emit(base);
  }

  async flag(note: string, by: "player" | "author"): Promise<void> {
    const base = this.base("flag", Math.max(0, this.deps.chat().length - 1));
    if (!base) return;
    const token = this.deps.ownership.mint();
    const impl = await (this.deps.impl ?? loadImpl)();
    if (!ownsFeedback(this.deps.ownership.check(token))) return;
    const event = { ...base, note, by };
    const settings = this.deps.settings();
    const frozen = impl.freezeCase(event, settings, { dump: this.deps.traceDump(event.chatId), captures: this.deps.captures() });
    const built = impl.buildRow({ ...event, caseId: frozen.id }, settings);
    this.deps.store((ledger) => impl.withCase(impl.withRow(ledger, built), frozen));
  }

  private base(kind: FeedbackKind, messageId: number): FeedbackEvent | null {
    if (!this.deps.on()) return null;
    const chatId = this.deps.chatId();
    if (!chatId) return null;
    if (this.textsChat !== chatId) {
      this.texts.clear();
      this.textsChat = chatId;
    }
    return { kind, at: new Date().toISOString(), chatId, messageId, stamp: this.deps.turn(chatId), place: this.deps.place() };
  }

  private remember(messageId: number, text: string, stamp: TurnStamp): void {
    this.texts.delete(messageId);
    this.texts.set(messageId, { text, stamp });
    if (this.texts.size > TEXT_LIMIT) this.texts.delete(this.texts.keys().next().value as number);
  }

  private emit(event: FeedbackEvent): void {
    const token = this.deps.ownership.mint();
    (this.deps.defer ?? ((run) => { setTimeout(run, 0); }))(() => { this.finish(event, token).catch(() => undefined); });
  }

  private async finish(event: FeedbackEvent, token: RunToken): Promise<void> {
    const impl = await (this.deps.impl ?? loadImpl)();
    if (!ownsFeedback(this.deps.ownership.check(token))) return;
    const built = impl.buildRow(event, this.deps.settings());
    this.deps.store((ledger) => impl.withRow(ledger, built));
  }
}
