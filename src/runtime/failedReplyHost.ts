import { getContext, isHostGenerating, readReasoningTags, startGroupVoice } from "@services/STAPI";
import { couldNot } from "@utils/writeResult";
import { residueTags } from "./emptyReply";
import { FailedReplyRecovery, failedPipelineStatus } from "./failedReply";
import { readFailedReplyWith, retryFailedReplyWith } from "./failedReplyState";
import { runtimeManager } from "./runtimeManager";
import type { TurnBridge } from "./turnBridge";

type FailedReplyHost = typeof import("@services/stHost/failedReply");

export function startFailedReplyRecovery(bridge: TurnBridge, chainPending: () => boolean): () => void {
  let host: FailedReplyHost | null = null;
  void import("@services/stHost/failedReply").then((loaded) => { host = loaded; }, () => undefined);
  const recovery = new FailedReplyRecovery({
    storyChat: () => (runtimeManager.getStory() ? runtimeManager.getLoadedChatId() : null),
    openChat: () => getContext().chatId ?? null,
    row: (messageId) => (getContext().chat as unknown[] | undefined)?.[messageId],
    chatLength: () => (getContext().chat as unknown[] | undefined)?.length ?? 0,
    busy: () => isHostGenerating() || chainPending(),
    errored: (messageId) => host?.isFailedStreamReply(messageId) ?? false,
    removeLast: (row) => host?.removeLastReply(row) ?? Promise.resolve(couldNot("the host helpers have not loaded")),
    retry: (member) => startGroupVoice(member),
    ownership: () => runtimeManager.getOwnership(),
    journal: (summary, note) => runtimeManager.noteRecap(summary, note),
    changed: () => runtimeManager.notify(),
    tags: () => residueTags(readReasoningTags()),
  });
  bridge.setFailedReplySeam({ claims: (messageId, type) => recovery.claims(messageId, type), playerSent: () => recovery.clear() });
  const unread = readFailedReplyWith(() => { const failed = recovery.current(); return failed ? failedPipelineStatus(failed) : null; });
  const unretry = retryFailedReplyWith(() => recovery.retry());
  return () => {
    bridge.setFailedReplySeam(null);
    unread();
    unretry();
  };
}
