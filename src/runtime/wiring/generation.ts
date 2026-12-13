import {
  clearStoryExtensionPrompt,
  countTokens,
  getContext,
  harnessOffersAgent,
  listConnectionProfiles,
  noteHostSettingsLoaded,
  profileExists,
  readExtensionPromptBlocks,
  readPromptBudget,
  readReasoningTags,
  rearmHostMacros,
  setStoryExtensionPrompt,
  subscribeToHostEvents,
  tokenizerIdentity,
  EXTENSION_SETTINGS_LOADED_EVENT,
  type HostSubscriptionEntry,
} from "@services/STAPI";
import { log } from "@utils/log";
import { runtimeManager } from "../runtimeManager";
import { busyWork } from "../busy";
import { WITHHOLD_CAP_MS, withholds, type GenerationIntent, type GenerationLifecycle } from "../generationLifecycle";
import { generationWatch } from "../generationWatch";
import { promptCost } from "../promptCost";
import { attachPromptBuckets } from "../promptBucketsHost";
import { attachPrefixDrift } from "../prefixDriftHost";
import { attachPromptWindow } from "../promptWindowHost";
import { roleHealth } from "../roleHealth";
import { roleDefaultFrom, setRoleDefault } from "../passProfiles";
import { modelCallLog } from "../modelCallLog";
import { spikeSeams } from "../spikeSeams";
import { awayNoticeLine, createAwayNotice } from "../awayNotice";
import { INJECTION_REGISTRY, type InjectionCarry } from "@constants/injectionRegistry";
import { residueTags, settledOnReply } from "../emptyReply";
import { observeRenderedReasoning } from "../reasoningRevision";
import { hostMessageId } from "../turnBridge";
import { isPlayerSend } from "../playerSend";
import type { LoreWiring } from "./lore";
import type { Disposers, LiveParts } from "./types";
import { waitHolds } from "@utils/waitHolds";

const notice = (line: () => string | null, spec: { key: string; depth: number; carry: InjectionCarry } = INJECTION_REGISTRY.awayNotice) =>
  createAwayNotice({ line, set: setStoryExtensionPrompt, clear: clearStoryExtensionPrompt }, spec);
const awayNotice = notice(() => awayNoticeLine(runtimeManager.getStory(), runtimeManager.getEngineState()?.blackboard.values ?? {}, getContext().chat ?? []));
const previously = notice(() => runtimeManager.getCachedSnapshot().carry?.block ?? null, INJECTION_REGISTRY.previously);

type IntentOf<K extends GenerationIntent["kind"]> = Extract<GenerationIntent, { kind: K }>;

const intentHandlers = (live: LiveParts, lore: LoreWiring | null) => ({
  opened: (intent: IntentOf<"opened">) => {
    lore?.loreWatch.opened(intent.type);
    runtimeManager.onGenerationStarted(intent.type);
    runtimeManager.setGenerationOpen(!withholds(intent.type));
    awayNotice.opened(intent.type);
    previously.opened(intent.type);
    runtimeManager.capturePayload("generation", intent.type);
    live.talk?.onGenerationStarted(intent.params, intent.type);
  },
  nested: (intent: IntentOf<"nested">) => {
    if (intent.withholds) {
      runtimeManager.onGenerationStarted(intent.type);
      awayNotice.withhold(intent.type);
      previously.withhold(intent.type);
      return;
    }
    runtimeManager.capturePayload();
    live.talk?.onGenerationStarted(intent.params, intent.type);
  },
  reapply: (intent: IntentOf<"reapply">) => {
    awayNotice.restore();
    previously.restore();
    runtimeManager.restoreTurnNotes();
    runtimeManager.clearPrivateInjection();
    if (intent.chid !== null) runtimeManager.onMemberDrafted(intent.chid);
  },
  closed: (intent: IntentOf<"closed">) => {
    runtimeManager.setGenerationOpen(false);
    awayNotice.closed();
    previously.closed();
    if (intent.reason !== "chat-changed") runtimeManager.clearPrivateInjection();
    live.talk?.onGenerationEnded();
  },
  settled: (intent: IntentOf<"settled">) => {
    if (intent.rendered) runtimeManager.clearCopilotNudge();
    runtimeManager.commitContinuityNote(settledOnReply(intent.rendered, intent.messageId, getContext().chat as unknown[] | undefined, residueTags(readReasoningTags())), intent.messageId);
    lore?.loreWatch.settled(intent.rendered);
  },
});

const dispatch = (handlers: ReturnType<typeof intentHandlers>, intent: GenerationIntent) => {
  switch (intent.kind) {
    case "opened": return handlers.opened(intent);
    case "nested": return handlers.nested(intent);
    case "reapply": return handlers.reapply(intent);
    case "closed": return handlers.closed(intent);
    default: return handlers.settled(intent);
  }
};

export const attachGenerationObservers = (live: LiveParts, disposers: Disposers, generation: GenerationLifecycle) => {
  disposers.push(busyWork.subscribe(() => runtimeManager.notify()));
  disposers.push(waitHolds.subscribe(() => runtimeManager.notify()));
  disposers.push(busyWork.attach(() => getContext().chatId ?? null));
  disposers.push(generationWatch.attach(() => generation.snapshot().openedCount));
  setRoleDefault((role) => roleDefaultFrom(listConnectionProfiles(), harnessOffersAgent)(role));
  disposers.push(() => setRoleDefault(null));
  disposers.push(roleHealth.attach({
    settings: () => runtimeManager.getExtractionSettings(),
    exists: profileExists,
    health: (id) => live.scheduler?.profileHealth(id) ?? null,
    notify: () => runtimeManager.notify(),
  }));
  disposers.push(modelCallLog.attach((record) => runtimeManager.recordModelCall(record)));
  disposers.push(attachPromptBuckets(() => runtimeManager.notify()));
  disposers.push(attachPrefixDrift(() => generation.snapshot()));
  disposers.push(attachPromptWindow(() => generation.snapshot()));
  disposers.push(promptCost.attach({
    count: countTokens, budget: readPromptBudget, notify: () => runtimeManager.notify(), busy: () => generation.snapshot().outermost !== null, tokenizer: tokenizerIdentity,
  }));
  disposers.push(runtimeManager.subscribe(() => {
    const blocks = readExtensionPromptBlocks();
    promptCost.request([...blocks.own, ...blocks.foreign].map((block) => block.value));
  }));
};

export const subscribeGenerationEvents = (live: LiveParts, generation: GenerationLifecycle, lore: LoreWiring | null, chatLastId: () => number, startupLoad: () => void) => {
  const handlers = intentHandlers(live, lore);
  let capTimer: ReturnType<typeof setTimeout> | null = null;
  const apply = (intents: GenerationIntent[]) => intents.forEach((intent) => {
    spikeSeams.generation?.(intent);
    dispatch(handlers, intent);
    if (intent.kind !== "opened" || !withholds(intent.type)) return;
    if (capTimer !== null) clearTimeout(capTimer);
    capTimer = setTimeout(() => { capTimer = null; apply(generation.expire()); }, WITHHOLD_CAP_MS);
  });
  live.interceptEntry = (type) => apply(generation.intercepted(type));
  const onStarted = async (...args: unknown[]) => {
    lore?.loreWatch.reassert();
    lore?.scanGating.reassert();
    lore?.storyLore.reassert();
    const rearmed = rearmHostMacros();
    if (rearmed) log.warn(`SillyTavern's macro engine changed; ${rearmed} story macros were registered with the engine now in use`);
    await runtimeManager.postNotes(args[0], args[2]);
    apply(generation.started(args, chatLastId() + 1));
    await lore?.onGenerationStarted(typeof args[0] === "string" ? args[0] : undefined, args[1] as Record<string, unknown> | undefined, args[2] === true);
  };
  const wrapper = { type: null as unknown };
  const entries: HostSubscriptionEntry[] = [
    {
      eventName: "GROUP_MEMBER_DRAFTED",
      handler: (characterId) => {
        generation.drafted(characterId);
        live.draftedBeat.drafted(characterId as number | [number], !withholds(wrapper.type));
      },
    },
    { eventName: "GENERATION_STARTED", handler: onStarted },
    { eventName: "MESSAGE_SENT", handler: (messageId) => {
      if (!isPlayerSend(hostMessageId(messageId), getContext().chat as unknown[] | undefined)) return;
      live.talk?.onPlayerMessage();
      void runtimeManager.innerPlayerLine().catch((error) => log.warn("inner beat failed", error));
      return lore?.onMessageSent();
    } },
    { eventName: "GENERATION_ENDED", handler: (...args: unknown[]) => { live.loudGate.release(); apply(generation.ended(args)); } },
    { eventName: "GENERATION_STOPPED", handler: (...args: unknown[]) => { live.loudGate.release(); live.talk?.onGenerationStopped(); apply(generation.stopped(args)); } },
    { eventName: "MESSAGE_RECEIVED", handler: (messageId, type) => {
      live.loudGate.release();
      live.talk?.onReplyRendered(hostMessageId(messageId), type);
      apply(generation.rendered(messageId, type));
    } },
    { eventName: "CHARACTER_MESSAGE_RENDERED", handler: (messageId, type) => {
      live.loudGate.release();
      const id = hostMessageId(messageId);
      if (id !== null) observeRenderedReasoning((getContext().chat ?? [])[id]);
      apply(generation.rendered(messageId, type));
    } },
    { eventName: "CHAT_CHANGED", handler: () => { live.loudGate.release(); apply(generation.chatChanged()); } },
    {
      eventName: "GROUP_WRAPPER_STARTED",
      handler: (payload) => {
        wrapper.type = (payload as Record<string, unknown> | undefined)?.type ?? null;
        live.talk?.onWrapperStarted(payload as Record<string, unknown> | undefined);
      },
    },
    {
      eventName: "GROUP_WRAPPER_FINISHED",
      handler: () => { wrapper.type = null; live.loudGate.release(); apply(generation.wrapperFinished()); void live.talk?.onWrapperFinished(); },
    },
    { eventName: EXTENSION_SETTINGS_LOADED_EVENT, handler: () => { noteHostSettingsLoaded(); startupLoad(); } },
  ];
  const off = subscribeToHostEvents(entries);
  return () => {
    off();
    if (capTimer !== null) clearTimeout(capTimer);
    capTimer = null;
    live.interceptEntry = undefined;
  };
};
