import { cleanWindowMessage } from "@extraction/windowHygiene";

export const scriptedOpening = (chat: readonly unknown[], messageId: number): boolean => {
  if ((chat[messageId] as { gen_started?: unknown } | undefined)?.gen_started) return false;
  for (let index = 0; index < Math.min(messageId, chat.length); index += 1) {
    const message = cleanWindowMessage(chat[index]);
    if (message.keep && message.isUser) return false;
  }
  return true;
};
