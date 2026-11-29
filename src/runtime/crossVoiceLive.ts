import { getContext, getPlayerName, readReplyText, rewriteReplyText } from "@services/STAPI";
import { coordinatorHosts } from "./coordinatorHosts";
import { crossVoicePass } from "./crossVoicePass";
import { ownNamePass } from "./ownNamePass";
import { replyRepairs } from "./replyRepairsLive";
import { enabledCharacterIds } from "./roster";
import { runtimeManager } from "./runtimeManager";
import { getGlobalSettings } from "./settingsStore";

const enabled = () => getGlobalSettings().talk.crossVoiceTrim;

const storyChat = () => {
  const open = getContext().chatId ?? null;
  return open !== null && open === runtimeManager.getLoadedChatId();
};

const journal = (summary: string, note: string, messageId: number) => runtimeManager.noteRecap(summary, note, "story", messageId);

export const startLiveCrossVoice = (): (() => void) => {
  const stopVoice = replyRepairs.add("cross-voice", crossVoicePass({
    enabled,
    storyChat,
    story: () => runtimeManager.getStory(),
    player: () => getPlayerName(),
    selfVoiced: () => enabledCharacterIds(runtimeManager.getStory(), coordinatorHosts.roster),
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
