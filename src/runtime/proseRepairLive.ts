import { getContext, readReplyText, rewriteReplyText } from "@services/STAPI";
import { log } from "@utils/log";
import { proseRepairPass, type ProseRepairKind } from "./proseRepairPass";
import { replyRepairs } from "./replyRepairsLive";
import { runtimeManager } from "./runtimeManager";
import { getGlobalSettings } from "./settingsStore";

const SWITCHES: Record<ProseRepairKind, () => boolean> = {
  gaze: () => getGlobalSettings().talk.gazeRepair,
  dash: () => getGlobalSettings().talk.dashRepair,
};

const storyChat = () => {
  const open = getContext().chatId ?? null;
  return open !== null && open === runtimeManager.getLoadedChatId();
};

export const startLiveProseRepairs = (): (() => void) => {
  const stops = (["gaze", "dash"] as const).map((kind) => replyRepairs.add(kind, proseRepairPass(kind, {
    enabled: SWITCHES[kind],
    storyChat,
    read: (messageId) => readReplyText(messageId),
    write: (messageId, text) => rewriteReplyText(messageId, text),
    repaired: (repair, messageId, result) => log.debug("prose repair", repair, messageId, `${result.repaired} of ${result.found}`),
  })));
  return () => { for (const stop of stops) stop(); };
};
