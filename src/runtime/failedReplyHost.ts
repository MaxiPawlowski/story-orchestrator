import { getContext, isHostGenerating, readReasoningTags, startGroupVoice, subscribeToHostEvents } from "@services/STAPI";
import { isRecord } from "@utils/guards";
import { couldNot } from "@utils/writeResult";
import { residueTags } from "./emptyReply";
import { FailedReplyRecovery, failedPipelineStatus } from "./failedReply";
import { withholds } from "./generationLifecycle";
import { readFailedReplyWith, retryFailedReplyWith } from "./failedReplyState";
import { runtimeManager } from "./runtimeManager";
import type { TurnBridge } from "./turnBridge";

type FailedReplyHost = typeof import("@services/stHost/failedReply");
type RefusalHost = typeof import("@services/stHost/generateRefusals");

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
    removeLast: (row) => {
      runtimeManager.feedback?.expectAutomatic("delete", ((getContext().chat as unknown[] | undefined)?.length ?? 0) - 1);
      return host?.removeLastReply(row) ?? Promise.resolve(couldNot("the host helpers have not loaded"));
    },
    retry: (member) => startGroupVoice(member),
    ownership: () => runtimeManager.getOwnership(),
    journal: (summary, note) => runtimeManager.noteRecap(summary, note),
    changed: () => runtimeManager.notify(),
    tags: () => residueTags(readReasoningTags()),
  });
  bridge.setFailedReplySeam({ claims: (messageId, type) => recovery.claims(messageId, type), playerSent: () => recovery.clear() });
  let refusals: { watch: InstanceType<RefusalHost["GenerateRefusalWatch"]>; uninstall: () => void } | null = null;
  let stopped = false;
  void import("@services/stHost/generateRefusals").then((loaded) => {
    if (stopped || refusals) return;
    const watch = new loaded.GenerateRefusalWatch();
    const installed = loaded.installGenerateRefusalWatch(watch, (member, refusal) => { recovery.refused(member, refusal); });
    if (installed.ok) refusals = { watch, uninstall: installed.uninstall };
  }, () => undefined);
  let loud = false;
  const draftedName = (): string | null => {
    const ctx = getContext();
    const chid = typeof ctx.characterId === "number" || (typeof ctx.characterId === "string" && ctx.characterId !== "") ? Number(ctx.characterId) : NaN;
    const name = Number.isInteger(chid) ? (ctx.characters ?? [])[chid]?.name : undefined;
    return typeof name === "string" && name ? name : null;
  };
  const offArm = subscribeToHostEvents([
    { eventName: "GENERATION_STARTED", handler: (type: unknown, _params: unknown, dryRun: unknown) => { loud = dryRun !== true && typeof type === "string" && !withholds(type); } },
    {
      eventName: "GENERATE_AFTER_DATA",
      handler: (payload: unknown, dryRun: unknown) => {
        if (dryRun === true || !loud || !refusals || !isRecord(payload)) return;
        refusals.watch.arm(draftedName(), typeof payload.prompt === "string" ? payload.prompt : null);
      },
    },
  ]);
  const unread = readFailedReplyWith(() => { const failed = recovery.current(); return failed ? failedPipelineStatus(failed) : null; });
  const unretry = retryFailedReplyWith(() => recovery.retry());
  return () => {
    stopped = true;
    offArm();
    refusals?.uninstall();
    refusals = null;
    bridge.setFailedReplySeam(null);
    unread();
    unretry();
  };
}
