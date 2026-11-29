import { isRecord } from "@utils/guards";
import type { WriteResult } from "@utils/writeResult";
import { REASONING_RESIDUE_TAGS, RECOVERABLE_REPLY_TYPES, visibleReplyText } from "./emptyReply";
import { beginRun, type RunOwnership } from "./runToken";
import type { PipelineStatus } from "./pipeline";

export const FAILED_REPLY_CHIP = "a reply did not arrive";

export type FailedReplyCause = "stopped" | "empty" | "memory" | "refused";

const CAUSE_TEXT: Record<FailedReplyCause, string> = {
  stopped: "the text model stopped answering",
  empty: "it came back with no text",
  memory: "the local text model could not load because the computer is short of memory",
  refused: "the text model could not take the request",
};

const CAUSE_DETAIL: Record<FailedReplyCause, string> = {
  stopped: "the reply's stream ended in a backend error",
  empty: "the reply came back with no text and no thought",
  memory: "the reply request was refused before any text: the text model could not load (memory)",
  refused: "the reply request was refused before any text",
};

export const failedReplyText = (members: readonly string[], errored: boolean, cause?: FailedReplyCause): string => {
  const who = members.length === 0 ? "A reply" : members.length === 1 ? `${members[0]}'s reply` : `Replies from ${members.slice(0, -1).join(", ")} and ${members[members.length - 1]}`;
  return `${who} did not arrive: ${CAUSE_TEXT[cause ?? (errored ? "stopped" : "empty")]}. Try again asks for ${members.length > 1 ? "them" : "it"}.`;
};

export interface ReplyRefusal {
  status: number;
  message: string | null;
  kind: string | null;
}

export const refusalCause = (refusal: ReplyRefusal): FailedReplyCause => (/not enough memory|commit/i.test(refusal.message ?? "") ? "memory" : "refused");

export interface FailedReply {
  chatId: string;
  members: string[];
  messageIds: number[];
  errored: boolean;
  removed: boolean;
  at: number;
  cause?: FailedReplyCause;
  reason?: string | null;
}

export const failedPipelineStatus = (failed: Pick<FailedReply, "members" | "errored" | "removed" | "cause" | "reason">): PipelineStatus => ({
  state: "error", text: failedReplyText(failed.members, failed.errored, failed.cause), chip: FAILED_REPLY_CHIP, needsSetup: false, nextAction: null, retryable: true,
  detail: `${CAUSE_DETAIL[failed.cause ?? (failed.errored ? "stopped" : "empty")]}; `
    + `${failed.removed ? "its empty message was removed" : "no story turn counted"}${failed.reason ? ` (${failed.reason})` : ""}`,
});

export const FAILED_REPLY_REMOVED = "A reply did not arrive, its empty message was removed";
export const FAILED_REPLY_KEPT = "A reply did not arrive, its empty message was left in place";
export const FAILED_REPLY_REFUSED = "A reply did not arrive, the text model refused the request";
export const FAILED_REPLY_WAIT_MS = 60000;
export const FAILED_REPLY_POLL_MS = 300;

export function isBlankReply(row: unknown, tags: readonly string[] = REASONING_RESIDUE_TAGS): boolean {
  if (!isRecord(row) || row.is_user === true || row.is_system === true || typeof row.mes !== "string") return false;
  if (visibleReplyText(row.mes, tags)) return false;
  const reasoning = isRecord(row.extra) && typeof row.extra.reasoning === "string" ? row.extra.reasoning.trim() : "";
  return reasoning.length === 0 && row.mes.trim().length === 0;
}

export interface FailedReplyDeps {
  storyChat: () => string | null;
  openChat: () => string | null;
  row: (messageId: number) => unknown;
  chatLength: () => number;
  busy: () => boolean;
  errored: (messageId: number) => boolean;
  removeLast: (row: unknown) => Promise<WriteResult>;
  retry: (member: string) => Promise<WriteResult>;
  ownership: () => RunOwnership;
  journal: (summary: string, note: string) => void;
  changed: () => void;
  tags?: () => readonly string[];
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class FailedReplyRecovery {
  private failure: FailedReply | null = null;
  private readonly claimed = new WeakSet<object>();
  private readonly removedAt = new Set<string>();
  private sweeping: Promise<void> | null = null;

  constructor(private readonly deps: FailedReplyDeps) {}

  current(): FailedReply | null {
    const failure = this.failure;
    if (!failure || failure.chatId !== this.deps.openChat()) return null;
    return { ...failure, members: [...failure.members], messageIds: [...failure.messageIds] };
  }

  private tags(): readonly string[] {
    return this.deps.tags?.() ?? REASONING_RESIDUE_TAGS;
  }

  claims(messageId: number, type: unknown): boolean {
    if (typeof type !== "string" || !RECOVERABLE_REPLY_TYPES.has(type)) return false;
    const chatId = this.deps.openChat();
    if (!chatId || this.deps.storyChat() !== chatId) return false;
    const row = this.deps.row(messageId);
    if (row === undefined && this.removedAt.has(`${chatId}:${messageId}`)) return true;
    if (!isRecord(row) || !isBlankReply(row, this.tags())) return false;
    if (this.claimed.has(row)) return true;
    this.claimed.add(row);
    const member = typeof row.name === "string" && row.name ? row.name : null;
    const errored = this.deps.errored(messageId);
    const same = this.failure?.chatId === chatId ? this.failure : null;
    this.failure = {
      chatId,
      members: [...new Set([...(same?.members ?? []), ...(member ? [member] : [])])],
      messageIds: [...(same?.messageIds ?? []), messageId],
      errored: errored || (same?.errored ?? false),
      removed: false,
      at: (this.deps.now ?? Date.now)(),
      ...(same?.cause ? { cause: same.cause, reason: same.reason ?? null } : {}),
    };
    this.deps.changed();
    this.sweeping ??= this.sweep().finally(() => { this.sweeping = null; });
    return true;
  }

  refused(member: string | null, refusal: ReplyRefusal): boolean {
    const chatId = this.deps.openChat();
    if (!chatId || this.deps.storyChat() !== chatId) return false;
    const same = this.failure?.chatId === chatId ? this.failure : null;
    const cause = refusalCause(refusal);
    this.failure = {
      chatId,
      members: [...new Set([...(same?.members ?? []), ...(member ? [member] : [])])],
      messageIds: [...(same?.messageIds ?? [])],
      errored: true,
      removed: same?.removed ?? false,
      at: (this.deps.now ?? Date.now)(),
      cause,
      reason: refusal.message ? `${refusal.status}: ${refusal.message}` : `HTTP ${refusal.status}`,
    };
    if (!same || same.cause !== cause) this.deps.journal(FAILED_REPLY_REFUSED, `${member ?? "a member"}: ${CAUSE_TEXT[cause]}; no story turn counted`);
    this.deps.changed();
    return true;
  }

  settled(): Promise<void> {
    return this.sweeping ?? Promise.resolve();
  }

  clear() {
    this.removedAt.clear();
    if (!this.failure) return;
    this.failure = null;
    this.deps.changed();
  }

  async retry(): Promise<WriteResult | null> {
    const failure = this.current();
    if (!failure) return null;
    await this.settled();
    let last: WriteResult | null = null;
    for (const member of failure.members) {
      last = await this.deps.retry(member);
      if (!last.ok) return last;
    }
    if (this.failure?.at === failure.at) this.clear();
    return last;
  }

  private async sweep(): Promise<void> {
    const run = beginRun(this.deps.ownership());
    const now = this.deps.now ?? (() => Date.now());
    const wait = this.deps.wait ?? sleep;
    const deadline = now() + FAILED_REPLY_WAIT_MS;
    do await wait(FAILED_REPLY_POLL_MS);
    while (this.deps.busy() && run.stillOwns() && now() < deadline);
    const failure = this.failure;
    if (!failure || !run.stillOwns() || this.deps.busy()) {
      if (failure && run.stillOwns()) this.deps.journal(FAILED_REPLY_KEPT, `${failure.members.join(", ") || "a member"}: SillyTavern was still busy a minute later`);
      return;
    }
    let removed = 0;
    while (run.stillOwns()) {
      const last = this.deps.chatLength() - 1;
      const row = this.deps.row(last);
      if (last < 0 || !isRecord(row) || !this.claimed.has(row) || !isBlankReply(row, this.tags())) break;
      const result = await this.deps.removeLast(row);
      if (!result.ok) break;
      this.removedAt.add(`${failure.chatId}:${last}`);
      removed += 1;
    }
    if (this.failure !== failure || !run.stillOwns()) return;
    const who = failure.members.join(", ") || "a member";
    const what = failure.errored ? "the text model stopped answering" : "it came back with no text";
    if (removed > 0) {
      this.failure = { ...failure, removed: true };
      this.deps.journal(FAILED_REPLY_REMOVED, `${who}: ${what}; ${removed} empty message${removed === 1 ? "" : "s"} removed, no story turn counted`);
      this.deps.changed();
    } else {
      this.deps.journal(FAILED_REPLY_KEPT, `${who}: ${what}; another message followed it, so it stays, and no story turn counted`);
    }
  }
}
