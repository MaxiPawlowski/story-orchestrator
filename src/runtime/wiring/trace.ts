import { getContext, subscribeToHostEvents, willAddUserMessage, type HostSubscriptionEntry } from "@services/STAPI";
import { withholds } from "../generationLifecycle";
import { isPlayerSend } from "../playerSend";
import { traceLog, type SpanEnd } from "../traceLog";
import { hostMessageId } from "../turnBridge";

interface OpenReply {
  end: (end: SpanEnd) => unknown;
  startedAt: number;
  firstTokenMs?: number;
}

const memberName = (characterId: unknown): string | null => {
  const id = Array.isArray(characterId) ? characterId[0] : characterId;
  const characters = getContext().characters as Array<{ name?: unknown }> | undefined;
  const name = typeof id === "number" ? characters?.[id]?.name : null;
  return typeof name === "string" ? name : null;
};

export type GenerationFeedback = (kind: "regenerate" | "empty-send") => void;

const playerGeneration = (type: unknown, options: unknown, dryRun: unknown): "regenerate" | "empty-send" | null => {
  if (dryRun === true) return null;
  const params = options && typeof options === "object" ? options as Record<string, unknown> : {};
  if (params.automatic_trigger || params.quiet_prompt || params.force_chid !== undefined) return null;
  if (type === "regenerate") return "regenerate";
  if (type !== undefined && type !== "normal") return null;
  return willAddUserMessage(type, params, false) ? null : "empty-send";
};

export const subscribeTraceEvents = (onGeneration: GenerationFeedback = () => undefined): (() => void) => {
  const detach = traceLog.attach(() => getContext().chatId ?? null);
  let drafted: string | null = null;
  let open: OpenReply | null = null;
  const close = (outcome: string) => {
    if (!open) return;
    open.end({ outcome, ...(open.firstTokenMs === undefined ? {} : { firstTokenMs: open.firstTokenMs }) });
    open = null;
  };
  const entries: HostSubscriptionEntry[] = [
    { eventName: "MESSAGE_SENT", handler: (messageId) => {
      const id = hostMessageId(messageId);
      const chat = getContext().chat as Array<{ mes?: unknown; swipe_id?: unknown }> | undefined;
      if (id !== null && isPlayerSend(id, chat)) traceLog.playerSent(getContext().chatId ?? null, id, chat?.[id]);
    } },
    { eventName: "GROUP_MEMBER_DRAFTED", handler: (characterId) => { drafted = memberName(characterId); } },
    { eventName: "GENERATION_STARTED", handler: (type, options, dryRun) => {
      const player = drafted === null ? playerGeneration(type, options, dryRun) : null;
      if (player) onGeneration(player);
      if (dryRun === true || withholds(type)) return;
      close("superseded");
      const startedAt = Date.now();
      const span = traceLog.begin({ kind: "reply", name: drafted ?? "reply", route: typeof type === "string" ? type : "normal", startedAt });
      open = { end: span.end, startedAt };
      drafted = null;
    } },
    { eventName: "STREAM_TOKEN_RECEIVED", handler: () => {
      if (open && open.firstTokenMs === undefined) open.firstTokenMs = Date.now() - open.startedAt;
    } },
    { eventName: "MESSAGE_RECEIVED", handler: () => close("ok") },
    { eventName: "GENERATION_STOPPED", handler: () => close("stopped") },
    { eventName: "GENERATION_ENDED", handler: () => close("ended") },
    { eventName: "CHAT_CHANGED", handler: () => { close("chat-changed"); drafted = null; } },
  ];
  const off = subscribeToHostEvents(entries);
  return () => { off(); detach(); };
};
