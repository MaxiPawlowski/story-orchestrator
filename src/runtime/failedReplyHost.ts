import { getContext, isHostGenerating, readReasoningTags, startGroupVoice } from "@services/STAPI";
import { isFailedStreamReply, removeLastReply } from "@services/stHost/failedReply";
import { residueTags } from "./emptyReply";
import { FailedReplyRecovery, failedPipelineStatus } from "./failedReply";
import { readFailedReplyWith, retryFailedReplyWith } from "./failedReplyState";
import { runtimeManager } from "./runtimeManager";
import { publishSpikeDebug } from "./spikeDebug";
import type { TurnBridge } from "./turnBridge";

export function startFailedReplyRecovery(bridge: TurnBridge, chainPending: () => boolean): () => void {
  const recovery = new FailedReplyRecovery({
    storyChat: () => (runtimeManager.getStory() ? runtimeManager.getLoadedChatId() : null),
    openChat: () => getContext().chatId ?? null,
    row: (messageId) => (getContext().chat as unknown[] | undefined)?.[messageId],
    chatLength: () => (getContext().chat as unknown[] | undefined)?.length ?? 0,
    busy: () => isHostGenerating() || chainPending(),
    errored: (messageId) => isFailedStreamReply(messageId),
    removeLast: (row) => removeLastReply(row),
    retry: (member) => startGroupVoice(member),
    ownership: () => runtimeManager.getOwnership(),
    journal: (summary, note) => runtimeManager.noteRecap(summary, note),
    changed: () => runtimeManager.notify(),
    tags: () => residueTags(readReasoningTags()),
  });
  bridge.setFailedReplySeam({ claims: (messageId, type) => recovery.claims(messageId, type), playerSent: () => recovery.clear() });
  const unread = readFailedReplyWith(() => { const failed = recovery.current(); return failed ? failedPipelineStatus(failed) : null; });
  const unretry = retryFailedReplyWith(() => recovery.retry());
  const unpublish = publishSpikeDebug({ failedReply: { current: () => recovery.current(), settled: () => recovery.settled() } });
  return () => {
    bridge.setFailedReplySeam(null);
    unread();
    unretry();
    unpublish();
  };
}
