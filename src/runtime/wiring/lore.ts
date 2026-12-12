import { draftedCardName, draftedLoreMember, forceActivateEntries, getContext, getScannableEntries, readScanBuffer, settingsReady, willAddUserMessage } from "@services/STAPI";
import { transcriptCopiersOn } from "@services/stHost/transcriptCopiers";
import { readCopiersWith } from "../transcriptCopiers";
import { tunnelVisionBooksWith } from "@services/stHost/tunnelVision";
import { readTunnelVisionWith } from "../tunnelVision";
import { TAVERNOS_FETCH_MARKER, tavernOsOnWith } from "@services/stHost/tavernOs";
import { readTavernOsWith } from "../tavernOs";
import { readExtensionConflictsWith } from "../extensionConflicts";
import { LoreSelector } from "../loreSelect";
import { LORE_PATH_BUDGET_MS } from "@judge/policy";
import { loreSelectTiming, type LoreSelectTrigger } from "../loreSelectTiming";
import type { JudgeRuntime } from "../judge";
import { runtimeManager } from "../runtimeManager";
import { withholds, type GenerationLifecycle } from "../generationLifecycle";
import { loreEvidence } from "../worldInfoEvidence";
import { startLoreEvidence } from "../worldInfoEvidenceHost";
import { startSamplerOverlay } from "../samplerOverlayHost";
import { startScanGating } from "../worldInfoScanHost";
import { startStoryLore } from "../storyLoreHost";
import { setApproachLoreReader, setLoreLifetimeReader, setLoreWhileReader, stagedPath } from "../worldInfoGates";
import { approachLoreEffects } from "@engine/lookahead";
import { lookaheadOf } from "../lookaheadView";
import type { Disposers, WindowAccess } from "./types";
import type { LorePinDeps } from "../lorePins";
import { log } from "@utils/log";
import { isRecord } from "@utils/guards";

const chatId = () => getContext().chatId ?? null;

const lorePinDeps = (): LorePinDeps => ({
  enabled: () => runtimeManager.getEffectiveSettings().worldInfo.lorePins,
  chatId,
  ownedChat: () => runtimeManager.getLoadedChatId(),
  story: () => runtimeManager.getStory(),
  values: () => runtimeManager.getEngineState()?.blackboard.values ?? null,
  log: () => runtimeManager.getBoundaryLog(),
  rows: () => getContext().chat ?? [],
  scannable: getScannableEntries,
  force: forceActivateEntries,
  restatesSecret: (text) => text.trim() !== "" && runtimeManager.memoryActions.restingText(text).trim() !== text.trim(),
  ownership: runtimeManager.getOwnership(),
});

const innermostType = (generation: GenerationLifecycle) => {
  const open = generation.snapshot();
  return open.nested.length ? open.nested[open.nested.length - 1] : open.outermost?.type ?? null;
};

const startGating = (disposers: Disposers, exclusive: Parameters<typeof startScanGating>[0]["exclusive"]) => {
  let scanGating: ReturnType<typeof startScanGating> | null = null;
  let scanGatingDisposed = false;
  void settingsReady().then(() => {
    if (scanGatingDisposed || scanGating) return;
    scanGating = startScanGating({
      settings: () => runtimeManager.getEffectiveSettings().worldInfo,
      chatId,
      ownedChat: () => runtimeManager.getLoadedChatId(),
      story: () => runtimeManager.getStory(),
      path: () => runtimeManager.getEngineState()?.visitedPath ?? [],
      filePath: () => {
        const state = runtimeManager.getEngineState();
        return state ? stagedPath(state.visitedPath, state.stagedFrom) : [];
      },
      values: () => runtimeManager.getEngineState()?.blackboard.values ?? {},
      mirrorBook: () => runtimeManager.getMirrorBook(),
      loreRoll: (book, uid) => runtimeManager.chance.loreRoll(book, uid),
      exclusive,
      ownership: runtimeManager.getOwnership(),
      journal: (summary, note) => runtimeManager.noteRecap(summary, note, "lore"),
      notify: () => runtimeManager.notify(),
    });
  });
  disposers.push(() => { scanGatingDisposed = true; scanGating?.dispose(); scanGating = null; });
  return { reassert: () => scanGating?.reassert() };
};

const startReplyEffort = (disposers: Disposers, generation: GenerationLifecycle) => {
  let stop: (() => void) | null = null;
  let disposed = false;
  disposers.push(() => { disposed = true; stop?.(); stop = null; });
  void import("../replyEffortLive").then(({ startLiveReplyEffort }) => {
    if (!disposed) stop = startLiveReplyEffort(generation);
  });
  void import("../dryNamesLive").then(({ startLiveDryNames }) => {
    if (!disposed) disposers.push(startLiveDryNames(generation));
  });
  void import("../cardOverlayHost").then(({ startCardOverlay }) => {
    if (!disposed) disposers.push(startCardOverlay(runtimeManager));
  });
  void import("../briefingDraftHost").then(({ startBriefingDraft }) => {
    if (!disposed) disposers.push(startBriefingDraft(runtimeManager));
  });
  void import("../replyContextHost").then(({ startReplyContext }) => {
    if (!disposed) disposers.push(startReplyContext());
  });
  void import("../sideSlotHost").then(({ startSideSlot }) => {
    if (!disposed) disposers.push(startSideSlot());
  });
};

const startApproachLore = (disposers: Disposers) => {
  setApproachLoreReader((story) => (story.checkpoints.some((checkpoint) => checkpoint.approach_lore?.length) ? approachLoreEffects(story, lookaheadOf({
    story, state: runtimeManager.getEngineState(), pendingTo: runtimeManager.getPendingCheckpointId(), scene: runtimeManager.getSceneRead(),
  })) : []));
  disposers.push(() => setApproachLoreReader(() => []));
};

export const startLore = (disposers: Disposers, judgeRuntime: JudgeRuntime, generation: GenerationLifecycle, { chatLastId, recentWindow }: WindowAccess) => {
  setLoreLifetimeReader(() => runtimeManager.getEffectiveSettings().worldInfo.loreLifetime);
  disposers.push(() => setLoreLifetimeReader(() => true));
  setLoreWhileReader(() => runtimeManager.getEffectiveSettings().worldInfo.loreWhile);
  disposers.push(() => setLoreWhileReader(() => true));
  startApproachLore(disposers);
  const lore = new LoreSelector({
    judge: () => judgeRuntime,
    getStory: () => runtimeManager.getStory(),
    getState: () => runtimeManager.getEngineState(),
    getWindow: recentWindow,
    getChatId: chatId,
    getLastMessageId: chatLastId,
    getEntries: getScannableEntries,
    force: forceActivateEntries,
    getScanBuffer: readScanBuffer,
    getDrafted: draftedCardName,
    getMember: draftedLoreMember,
    lexical: () => {
      const settings = runtimeManager.getEffectiveSettings().worldInfo;
      return { fallback: settings.lexicalFallback, prefilter: settings.lexicalPrefilter, tiebreak: settings.lexicalTiebreak, hold: settings.holdRound, preferKnown: settings.preferKnown };
    },
    getPlayerTurn: () => {
      const rows = getContext().chat ?? [];
      for (let index = rows.length - 1; index >= 0; index -= 1) {
        const row = rows[index];
        if (isRecord(row) && row.is_user === true) return index;
      }
      return null;
    },
    getUnknownNames: async () => {
      const story = runtimeManager.getStory();
      const values = runtimeManager.getEngineState()?.blackboard.values;
      if (!story || !values) return [];
      const { knownEntities, unknownEntityNames } = await import("@engine/codex");
      return unknownEntityNames(story, knownEntities(story, values, runtimeManager.getEnabledCharacterIds()));
    },
    getLoreState: async () => {
      const story = runtimeManager.getStory();
      const values = runtimeManager.getEngineState()?.blackboard.values;
      if (!story || !values || !runtimeManager.getEffectiveSettings().worldInfo.loreState) return null;
      const { readLoreState } = await import("../loreStateRead");
      return readLoreState(story, values, runtimeManager.getEnabledCharacterIds());
    },
    aliases: () => runtimeManager.getEffectiveSettings().worldInfo.loreAliases,
    pathBudget: () => (runtimeManager.getEffectiveSettings().sidePass.loreBudget ? LORE_PATH_BUDGET_MS : null),
    ownership: runtimeManager.getOwnership(),
  });
  globalThis.storyOrchestratorLore = { selector: lore, willAddUserMessage };
  const loreWatch = startLoreEvidence({
    chatId,
    context: () => runtimeManager.getRunContext(),
    story: () => runtimeManager.getStory(),
    state: () => runtimeManager.getEngineState(),
    mirrorBook: () => runtimeManager.getMirrorBook()?.name ?? null,
    lastMessageId: chatLastId,
    innermostType: () => innermostType(generation),
    journal: (flag) => runtimeManager.noteRecap(flag.summary, flag.detail, "lore"),
    fired: (record) => runtimeManager.recordLoreFired(record),
    notify: () => runtimeManager.notify(),
  });
  disposers.push(() => loreWatch.dispose());
  disposers.push(startSamplerOverlay({ chatId, generation: () => generation.snapshot(), journal: (summary, note) => runtimeManager.noteRecap(summary, note) }));
  startReplyEffort(disposers, generation);
  globalThis.storyOrchestratorLoreEvidence = loreEvidence;
  const storyLore = startStoryLore({
    chatId, ownedChat: () => runtimeManager.getLoadedChatId(), story: () => runtimeManager.getStory(), overlay: () => runtimeManager.getStagecraftState().overlay ?? [],
  });
  disposers.push(storyLore.dispose);
  disposers.push(readCopiersWith(() => transcriptCopiersOn(getContext().extensionSettings)));
  const conflicts = { release: null as (() => void) | null, stopped: false };
  disposers.push(() => { conflicts.stopped = true; conflicts.release?.(); });
  void import("@services/stHost/extensionConflicts").then(({ extensionConflictsWith }) => {
    if (conflicts.stopped) return;
    conflicts.release = readExtensionConflictsWith(() => {
      const context = getContext();
      return extensionConflictsWith({
        settings: context.extensionSettings, manifest: context.getExtensionManifest, storage: (key) => globalThis.localStorage?.getItem(key) ?? null,
        mainApi: context.mainApi, chatCompletion: context.chatCompletionSettings,
      });
    });
  });
  disposers.push(readTunnelVisionWith(() => {
    const context = getContext();
    return tunnelVisionBooksWith({ settings: context.extensionSettings, manifest: context.getExtensionManifest });
  }));
  disposers.push(readTavernOsWith(() => {
    const context = getContext();
    return tavernOsOnWith({ settings: context.extensionSettings, manifest: context.getExtensionManifest, marker: Reflect.get(globalThis, TAVERNOS_FETCH_MARKER) });
  }));
  const scanGating = startGating(disposers, {
    useActive: () => judgeRuntime.active("loreExclusive"),
    messageId: chatLastId,
    loud: () => generation.snapshot().outermost !== null && !withholds(innermostType(generation)),
    selection: () => lore.completeSelection(),
  });

  const forcedThisRun = { picks: [] as Array<{ world: string; uid: number; comment: string }>, all: [] as Array<{ world: string; uid: number }> };
  const budget = { stop: null as (() => void) | null, disposed: false };
  disposers.push(() => { budget.disposed = true; budget.stop?.(); });
  void import("../loreBudgetHost").then(({ startLoreBudget }) => {
    if (budget.disposed) return;
    budget.stop = startLoreBudget({
      enabled: () => runtimeManager.getEffectiveSettings().worldInfo.budgetEvidence,
      chatId,
      ownedChat: () => runtimeManager.getLoadedChatId(),
      story: () => runtimeManager.getStory(),
      loud: () => generation.snapshot().outermost !== null && !withholds(innermostType(generation)),
      forced: () => forcedThisRun.all,
      notify: () => runtimeManager.notify(),
    });
  });
  const examples = { stop: null as (() => void) | null, disposed: false };
  disposers.push(() => { examples.disposed = true; examples.stop?.(); });
  void import("../exampleDropHost").then(({ startExampleDrop }) => {
    if (examples.disposed) return;
    examples.stop = startExampleDrop({
      chatId,
      ownedChat: () => runtimeManager.getLoadedChatId(),
      playing: () => runtimeManager.getStory() !== null,
      loud: () => generation.snapshot().outermost !== null && !withholds(innermostType(generation)),
      notify: () => runtimeManager.notify(),
    });
  }).catch((error) => log.warn("the example dialogue watch did not start", error));
  const select = (trigger: LoreSelectTrigger, generationType?: string) => lore.select(trigger, generationType)
    .then((selection) => { if (selection) { forcedThisRun.picks = selection.picks; forcedThisRun.all = selection.picks; loreWatch.forced(selection.picks); } })
    .catch((error) => log.warn("lore-select failed", error));
  const timing = loreSelectTiming({ active: () => lore.active(), willAddUserMessage, select });
  const pin = async (type: string) => {
    const { pinLore } = await import("../lorePins");
    const plan = await pinLore(lorePinDeps(), withholds(type));
    if (plan?.pinned.length) {
      forcedThisRun.all = [...forcedThisRun.picks, ...plan.pinned];
      loreWatch.forced([...forcedThisRun.picks, ...plan.pinned]);
    }
  };
  const onGenerationStarted: typeof timing.onGenerationStarted = async (type, params, dryRun) => {
    if (!dryRun) {
      forcedThisRun.picks = [];
      forcedThisRun.all = [];
    }
    await timing.onGenerationStarted(type, params, dryRun);
  };
  const onIntercept = async (type: string, aborted: boolean) => {
    await timing.onIntercept(type, aborted);
    if (!aborted) await pin(type).catch((error) => log.warn("lore pins failed", error));
  };
  return { loreWatch, scanGating, storyLore, onGenerationStarted, onIntercept, onMessageSent: timing.onMessageSent };
};

export type LoreWiring = ReturnType<typeof startLore>;
