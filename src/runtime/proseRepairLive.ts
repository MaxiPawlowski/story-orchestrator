import { getContext, readReplyText, rewriteReplyText } from "@services/STAPI";
import { repairDashes, repairGaze } from "../polish/proseRepair";
import { log } from "@utils/log";
import { liveIds } from "./compactHistory";
import { HistoryRepairCache, repairHistoryRows, type HistoryRepair, type HistoryRow } from "./proseHistory";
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

const HISTORY_REPAIRS: Record<ProseRepairKind, HistoryRepair> = { gaze: (text) => repairGaze(text), dash: (text) => repairDashes(text) };

const historyCache = new HistoryRepairCache();

export const applyLiveProseHistory = (rows: HistoryRow[]): number => {
  if (!getGlobalSettings().talk.historyRepair || !storyChat()) return 0;
  const kinds = (["gaze", "dash"] as const).filter((kind) => SWITCHES[kind]());
  if (!kinds.length) return 0;
  const live = getContext().chat ?? [];
  const ids = liveIds(live);
  const repairs = kinds.map((kind) => HISTORY_REPAIRS[kind]);
  const scope = `${getContext().chatId ?? ""}|${kinds.join(",")}`;
  return repairHistoryRows(rows, (row) => ids.get(row.extra) ?? null, live, (saved) => historyCache.repaired(scope, saved, repairs));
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
