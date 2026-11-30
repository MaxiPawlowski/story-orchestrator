import { getContext, readReplyText, rewriteReplyText } from "@services/STAPI";
import { replyRepairs } from "./replyRepairsLive";
import { runtimeManager } from "./runtimeManager";
import { getGlobalSettings } from "./settingsStore";
import { strayScriptPass } from "./strayScriptPass";

const storyChat = () => {
  const open = getContext().chatId ?? null;
  return open !== null && open === runtimeManager.getLoadedChatId();
};

export const startLiveStrayScript = (): (() => void) => replyRepairs.add("stray-script", strayScriptPass({
  enabled: () => getGlobalSettings().display.strayScriptRepair,
  storyChat,
  read: (messageId) => readReplyText(messageId),
  write: (messageId, text) => rewriteReplyText(messageId, text),
  journal: (summary, note, messageId) => runtimeManager.noteRecap(summary, note, "story", messageId),
}));
