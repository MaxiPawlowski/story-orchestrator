import { getContext } from "@services/STAPI";
import { FeedbackPort } from "../feedbackPort";
import type { RuntimeManager } from "../runtimeManager";
import { getGlobalSettings } from "../settingsStore";
import { traceLog } from "../traceLog";
import type { TurnBridge } from "../turnBridge";

const replyRoute = (): string | null => {
  const context = getContext();
  const api = typeof context.mainApi === "string" ? context.mainApi : "";
  const model = typeof context.onlineStatus === "string" ? context.onlineStatus : "";
  return api || model ? `${api}/${model}` : null;
};

export function startFeedback(manager: RuntimeManager, bridge: TurnBridge): () => void {
  const port = new FeedbackPort({
    on: () => getGlobalSettings().diagnostics.feedback && manager.getLoadedChatId() !== null,
    ownership: manager.getOwnership(),
    chatId: () => manager.getLoadedChatId(),
    chat: () => (Array.isArray(getContext().chat) ? getContext().chat : []),
    turn: (chatId) => traceLog.turnFor(chatId),
    place: () => {
      const snapshot = manager.getCachedSnapshot();
      return { boundary: manager.getEngineState()?.boundary ?? 0, checkpoint: snapshot.activeCheckpointId, storyId: snapshot.storyId, route: replyRoute() };
    },
    settings: () => manager.getEffectiveSettings(),
    store: (change) => manager.updateFeedback(change),
    traceDump: (chatId) => traceLog.dump(chatId),
    captures: () => manager.getPayloadCaptures(),
  });
  manager.feedback = port;
  bridge.setFeedbackSeam(port);
  return () => {
    bridge.setFeedbackSeam(null);
    if (manager.feedback === port) manager.feedback = null;
  };
}
