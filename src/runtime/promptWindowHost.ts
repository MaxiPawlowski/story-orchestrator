import { getContext, subscribeToHostEvents } from "@services/STAPI";
import { isRecord } from "@utils/guards";
import { withholds, type GenerationLifecycleSnapshot } from "./generationLifecycle";
import { requestPromptText } from "./prefixDriftPort";
import { oldestInWindow, promptWindow } from "./promptWindow";
import { headTokens, oldestQuoted, promptRoom, roomKey } from "./promptRoom";

export function attachPromptWindow(snapshot: () => GenerationLifecycleSnapshot): () => void {
  const off = subscribeToHostEvents([
    {
      eventName: "GENERATE_AFTER_DATA",
      handler: (payload: unknown, dryRun: unknown) => {
        const open = snapshot().outermost;
        if (dryRun === true || !isRecord(payload) || open === null || withholds(open.type)) return;
        const text = requestPromptText(payload);
        if (!text) return;
        const context = getContext();
        const rows = context.chat ?? [];
        const oldest = oldestInWindow(text, rows);
        promptWindow.observe(oldest);
        const key = roomKey(context.chatId, context.characterId);
        if (key) promptRoom.observe(key, headTokens(text, rows, oldestQuoted(text, rows)));
      },
    },
    { eventName: "CHAT_CHANGED", handler: () => { promptWindow.reset(); promptRoom.reset(); } },
  ]);
  return () => {
    off();
    promptWindow.reset();
    promptRoom.reset();
  };
}
