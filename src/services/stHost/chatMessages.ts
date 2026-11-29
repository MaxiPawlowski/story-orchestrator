import { getContext } from "./context";
import { isRecord } from "@utils/guards";
import { couldNot, wrote, type WriteResult } from "@utils/writeResult";

export interface HostReplyText {
  mes: string;
  reasoning: string;
  isUser: boolean;
  name?: string;
}

export function readReplyText(messageId: number): HostReplyText | null {
  const message = getContext()?.chat?.[messageId];
  if (!isRecord(message) || typeof message.mes !== "string") return null;
  const reasoning = isRecord(message.extra) && typeof message.extra.reasoning === "string" ? message.extra.reasoning : "";
  return { mes: message.mes, reasoning, isUser: message.is_user === true, ...(typeof message.name === "string" ? { name: message.name } : {}) };
}

export function rewriteReplyText(messageId: number, text: { mes: string; reasoning: string }): WriteResult {
  const context = getContext();
  const message = context?.chat?.[messageId];
  if (!isRecord(message) || typeof message.mes !== "string") return couldNot("the message is no longer in the open chat");
  message.mes = text.mes;
  message.extra = { ...(isRecord(message.extra) ? message.extra : {}), reasoning: text.reasoning };
  const swipe = message.swipe_id;
  if (typeof swipe === "number" && Array.isArray(message.swipes) && typeof message.swipes[swipe] === "string") message.swipes[swipe] = text.mes;
  const info = typeof swipe === "number" && Array.isArray(message.swipe_info) ? message.swipe_info[swipe] : null;
  if (isRecord(info) && isRecord(info.extra)) info.extra = { ...info.extra, reasoning: text.reasoning };
  context.updateMessageBlock?.(messageId, message);
  return wrote();
}

export const EMPTY_REPLY_SWIPE_SOURCE = "story-orchestrator-empty-reply";

export function swipeForNewReply(messageId: number, row: unknown): Promise<WriteResult> {
  const context = getContext();
  const swipe = context?.swipe;
  const chat = context?.chat;
  if (typeof swipe?.right !== "function") return Promise.resolve(couldNot("this SillyTavern cannot swipe a reply from an extension"));
  if (!Array.isArray(chat) || chat[messageId] !== row || messageId !== chat.length - 1) return Promise.resolve(couldNot("the reply is no longer the last message"));
  if (swipe.isAllowed?.() === false) return Promise.resolve(couldNot("SillyTavern does not allow a swipe right now"));
  return Promise.resolve()
    .then(() => swipe.right?.(null, { source: EMPTY_REPLY_SWIPE_SOURCE, message: row }))
    .then(() => wrote(), () => couldNot("SillyTavern could not swipe the reply"));
}

export async function removeLastReply(row: unknown): Promise<WriteResult> {
  const context = getContext() as unknown as { chat?: unknown[]; deleteLastMessage?: () => Promise<void> } | undefined;
  const chat = context?.chat;
  if (typeof context?.deleteLastMessage !== "function") return couldNot("SillyTavern cannot delete the last message from an extension");
  if (!Array.isArray(chat) || chat.length === 0 || chat[chat.length - 1] !== row) return couldNot("the reply is no longer the last message");
  try {
    await context.deleteLastMessage();
  } catch {
    return couldNot("SillyTavern could not delete the reply");
  }
  return chat[chat.length - 1] === row ? couldNot("the reply is still the last message") : wrote();
}

export function readReasoningTags(): string[] {
  const reasoning = getContext()?.powerUserSettings?.reasoning;
  if (!isRecord(reasoning)) return [];
  return [reasoning.prefix, reasoning.suffix].filter((tag): tag is string => typeof tag === "string");
}

export function sendSystemChatMessage(text: string): WriteResult {
  const context = getContext() as unknown as {
    sendSystemMessage?: (type: string, text?: string, extra?: Record<string, unknown>) => void;
  } | undefined;
  if (typeof context?.sendSystemMessage !== "function") return couldNot("this SillyTavern has no system-message API");
  context.sendSystemMessage("generic", text);
  return wrote();
}
