import { getContext, getPlayerName, readReplyText, rewriteReplyText } from "@services/STAPI";
import { crossVoicePass } from "./crossVoicePass";
import { ownNamePass } from "./ownNamePass";
import { replyRepairs } from "./replyRepairsLive";
import { runtimeManager } from "./runtimeManager";
import { getGlobalSettings } from "./settingsStore";

const enabled = () => getGlobalSettings().talk.crossVoiceTrim;

const storyChat = () => {
  const open = getContext().chatId ?? null;
  return open !== null && open === runtimeManager.getLoadedChatId();
};

const journal = (summary: string, note: string) => runtimeManager.noteRecap(summary, note);

export const startLiveCrossVoice = (): (() => void) => {
  const stopVoice = replyRepairs.add("cross-voice", crossVoicePass({
    enabled,
    storyChat,
    story: () => runtimeManager.getStory(),
    player: () => getPlayerName(),
    read: (messageId) => readReplyText(messageId),
    write: (messageId, text) => rewriteReplyText(messageId, text),
    journal,
  }));
  const stopName = replyRepairs.add("own-name", ownNamePass({
    enabled,
    storyChat,
    read: (messageId) => readReplyText(messageId),
    write: (messageId, text) => rewriteReplyText(messageId, text),
    journal,
  }));
  return () => { stopName(); stopVoice(); };
};
