import { getContext, listConnectionProfiles, observeSamplerPayloads } from "@services/STAPI";
import { servedSlots } from "@services/stHost/servedContext";
import { readSideSlotWith } from "@services/stHost/sideSlot";
import { chatSlotOf, sideSlotOf } from "@services/stHost/sideSlotPlan";
import { runtimeManager } from "./runtimeManager";
import { pinChatSlot } from "./chatSlot";

const replyServer = (): string | null => {
  const context = getContext();
  return context.mainApi === "textgenerationwebui" && context.textCompletionSettings?.type === "llamacpp" ? context.getTextGenServer?.("llamacpp") ?? null : null;
};

export const startSideSlot = (): (() => void) => {
  const on = () => runtimeManager.getEffectiveSettings().sidePass.sideSlot;
  const stopSide = readSideSlotWith((profileId) => {
    const reply = on() ? replyServer() : null;
    const profile = reply ? listConnectionProfiles().find((entry) => entry.id === profileId) : undefined;
    return reply && profile?.kind === "text" && profile.source === "llamacpp" ? sideSlotOf(reply, profile.apiUrl, servedSlots(reply)) : null;
  });
  const stopPin = observeSamplerPayloads({
    textgen: (payload, dryRun) => {
      const chatId = getContext().chatId ?? null;
      if (!dryRun) pinChatSlot(payload, chatId !== null && runtimeManager.getRunContext().chatId === chatId, on(), (url) => chatSlotOf(url, servedSlots(url)));
    },
    chat: () => undefined,
  });
  return () => { stopSide(); stopPin(); };
};
