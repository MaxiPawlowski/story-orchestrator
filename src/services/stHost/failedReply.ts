import { couldNot, wrote, type WriteResult } from "@utils/writeResult";
import { getContext } from "./context";
import { scriptModule } from "./modules";
import type { StopReadableStream } from "./streamGuard";

export const failedStream = (stream: StopReadableStream | null | undefined, messageId: number): boolean =>
  Boolean(stream && stream.messageId === messageId && stream.isStopped && !stream.isFinished);

export const isFailedStreamReply = (messageId: number): boolean => failedStream((scriptModule.streamingProcessor as StopReadableStream | null) ?? null, messageId);

export function removeLastReply(row: unknown): Promise<WriteResult> {
  const context = getContext() as unknown as { chat?: unknown[]; deleteLastMessage?: () => Promise<void> } | undefined;
  const chat = context?.chat;
  const remove = context?.deleteLastMessage;
  if (typeof remove !== "function") return Promise.resolve(couldNot("SillyTavern cannot delete the last message from an extension"));
  if (!Array.isArray(chat) || chat.length === 0 || chat[chat.length - 1] !== row) return Promise.resolve(couldNot("the reply is no longer the last message"));
  return Promise.resolve()
    .then(() => remove.call(context))
    .then(() => (chat[chat.length - 1] === row ? couldNot("the reply is still the last message") : wrote()), () => couldNot("SillyTavern could not delete the reply"));
}
