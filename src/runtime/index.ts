import { watchVoiceChain } from "./voiceBusy";
import { getChatWindow } from "@extraction/index";
import { checkLibraryIndex } from "./libraryIndexPort";
import {
  clearStoryExtensionPrompt, getContext, loadPersonasModule, loadPersonaWrites, noteHostSettingsLoaded, readPersonas,
  getActiveGroup, installDraftGuard,
  isUserStoppedReply, onGroupEdited, onLorebookListChanged, setStoryExtensionPrompt, settingsReady, startSaveWatcherSurface, subscribeToHostEvents, watchPendingWorldSaves,
  loadHostOverrides,
} from "@services/STAPI";
import { registerRuntimeMacros } from "./macros";
import { startMirrorReaper } from "./mirrorReaperHost";
import { onChanceDraw } from "./chance";
import { startPlaysIndex } from "./playsIndexHost";
import { startStoryScenario } from "./storyScenarioHost";
import { installPersonaHost } from "./playerSetupPort";
import { livePersonaHost } from "./personaHostLive";
import { startEmptyReplyRecovery } from "./emptyReplyHost";
import { runtimeManager } from "./runtimeManager";
import { DIRECTOR_WINDOW_MESSAGES } from "./talkChain";
import { GenerationLifecycle } from "./generationLifecycle";
import { settledWindowAccess } from "./settledWindow";
import { readableLastId } from "./stoppedReply";
import { LoudGenerationGate } from "./loudGenerationGate";
import { isTurnMessageType, TurnBridge } from "./turnBridge";
import { RequirementsWatch } from "./requirementsWatch";
import { currentChat, loadAtStartup } from "./chatIdentity";
import { journalSettingsWrite, onSettingsWrite, scopeToOpenChat, type SettingsWrite } from "./librarySave";
import { onChatWrite } from "./persistence";
import { onWizardSessionSave } from "./wizardSessions";
import { startScheduler } from "./wiring/scheduler";
import { startJudge, startScene } from "./wiring/judgeScene";
import { loreKit } from "./lorePort";
import type { CopierFilter } from "./copierFilterHost";
import { startKeepLastQuestion, startPromptTrials, startTalk } from "./wiring/talk";
import { attachGenerationObservers, subscribeGenerationEvents } from "./wiring/generation";
import { subscribeTraceEvents } from "./wiring/trace";
import { startFeedback } from "./wiring/feedback";
import { publishSpikeDebug } from "./spikeDebug";
import type { Disposers, LiveParts, WindowAccess } from "./wiring/types";
import { log } from "@utils/log";
import { readGatingModeWith } from "./worldInfoMode";
import { getGlobalSettings } from "./settingsStore";
import { CHAT_LOADING_STATUS, loadInlineComposer } from "./snapshotBuilder";
import { loadGameComposer } from "./gameSnapshot";
import { loadChapterKit, storyEnded } from "./chapterPort";
import { DraftedBeat } from "./draftedBeat";

export const FEATURE_FAILED_TEXT = (feature: string) => `${feature} could not load — reload SillyTavern.`;

const featureFailed = (feature: string, error: unknown) => {
  log.warn(`${feature} failed to start`, error);
  globalThis.window?.toastr?.info?.(FEATURE_FAILED_TEXT(feature), "Story Orchestrator");
};

let started = false;
let mediaLoaded = false;
let bridge: TurnBridge | null = null;
let slashRegistered = false;
let privateInjectionUnsub: (() => void) | null = null;
const live: LiveParts = { scheduler: null, scene: null, talk: null, typedJudge: null, loudGate: new LoudGenerationGate(),
  draftedBeat: new DraftedBeat({ prepare: (id) => runtimeManager.prepareDraftedBeat(id), apply: (id) => runtimeManager.onMemberDrafted(id) }) };
// Every subscription startRuntime makes, so stopRuntime can undo it. Without this a
// stop/start cycle left the previous run listening, and each boundary dispatched twice — once into
// live wiring and once into a scheduler and scene coordinator that had already been torn down.
const runtimeDisposers: Disposers = [];

const startupLoad = () => loadAtStartup({ load: () => runtimeManager.loadSelectedFromChat(), ownership: () => runtimeManager.getOwnership(), loaded: (chat) => bridge?.noteLoaded(chat) });

const registerSlashCommandsWhenReady = (attempt = 0) => {
  if (slashRegistered) return;
  void import("./slashCommands").then(({ registerSlashCommands }) => {
    if (slashRegistered) return;
    try {
      slashRegistered = registerSlashCommands(runtimeManager);
    } catch (error) {
      log.warn("slash command registration failed", error);
    }
    if (!slashRegistered && attempt < 100) window.setTimeout(() => registerSlashCommandsWhenReady(attempt + 1), 100);
  }, (error: unknown) => featureFailed("Slash commands", error));
};

const spikePort = () => ({
  flags: () => getGlobalSettings().spikes,
  raw: () => runtimeManager.getPlayedStoryRaw(),
  story: () => runtimeManager.getStory(),
  log: () => runtimeManager.getBoundaryLog(),
  shape: () => runtimeManager.getSnapshot().pacing.shapeOverride ?? null,
  chat: (): readonly unknown[] => (Array.isArray(getContext().chat) ? getContext().chat : []),
  prompt: {
    set: (key: string, text: string, depth: number) => { setStoryExtensionPrompt(key, text, depth); },
    clear: (key: string) => { clearStoryExtensionPrompt(key); },
  },
});

const startPersonaHost = () => {
  runtimeDisposers.push(installPersonaHost(livePersonaHost(loadPersonaWrites, () => readPersonas(), (error) => log.warn("persona controls did not load", error))));
  void Promise.resolve().then(loadPersonasModule).then(() => runtimeManager.notify(), (error: unknown) => log.warn("personas.js did not load; the start page reads no persona", error));
  void import("./playerRoleHost").then(({ startPlayerRole }) => { if (started) runtimeDisposers.push(startPlayerRole(runtimeManager)); })
    .catch((error: unknown) => featureFailed("Who you are in this story", error));
};

const registerHostSurfaces = () => {
  // A build with no MacrosParser throws on the first registration, and this call sits
  // in the middle of startRuntime: unguarded, a missing macro engine would take the bridge, the judge,
  // lore selection and speaker direction down with it. The capability report is where it is shown.
  try {
    runtimeDisposers.push(registerRuntimeMacros(runtimeManager));
  } catch (error) {
    log.warn("host macros unavailable; {{story_*}} will not resolve", error);
  }
  void import("./liveSuite").then(({ registerLiveSuite }) => { if (started) registerLiveSuite(runtimeManager); });
  runtimeDisposers.push(startStoryScenario());
  void import("./checkOutcomeHost").then(({ startCheckOutcome }) => { if (started) runtimeDisposers.push(startCheckOutcome(runtimeManager)); })
    .catch((error: unknown) => featureFailed("Check outcomes", error));
  startPersonaHost();
  void import("./spikes/install").then(({ installSpikes }) => {
    if (!started) return;
    let unpublish = () => {};
    runtimeDisposers.push(installSpikes(spikePort(), (debug) => {
      unpublish();
      unpublish = debug ? publishSpikeDebug(debug) : () => {};
    }));
  });
  window.setTimeout(() => registerSlashCommandsWhenReady(), 0);
  window.setTimeout(() => registerSlashCommandsWhenReady(), 1000);
};

const startWatches = () => {
  bridge = new TurnBridge(runtimeManager, runtimeManager.chatSave);
  bridge.setStopSeam(isUserStoppedReply);
  bridge.start();
  runtimeDisposers.push(startFeedback(runtimeManager, bridge));
  runtimeDisposers.push(startEmptyReplyRecovery(bridge, {
    chainPending: () => live.talk?.chainPending() ?? false,
    outcome: (messageId, outcome) => live.talk?.onEmptyReplyOutcome(messageId, outcome),
  }));
  void import("./failedReplyHost").then(({ startFailedReplyRecovery }) => {
    if (started && bridge) runtimeDisposers.push(startFailedReplyRecovery(bridge, () => live.talk?.chainPending() ?? false));
  });
  void import("./spikes").then(({ installSpikes }) => { if (started && bridge) runtimeDisposers.push(installSpikes(bridge, runtimeManager, () => live.scheduler)); });
  const requirementsWatch = new RequirementsWatch(runtimeManager.requirementsHost, subscribeToHostEvents, undefined, [onGroupEdited, onLorebookListChanged]);
  requirementsWatch.start();
  runtimeDisposers.push(() => requirementsWatch.stop());
  runtimeDisposers.push(startMirrorReaper(() => runtimeManager.notify()));
  runtimeDisposers.push(onChanceDraw((draw) => runtimeManager.recordChanceDraw(draw, Array.isArray(getContext().chat) ? getContext().chat.length - 1 : -1)));
  runtimeDisposers.push(startPlaysIndex({
    subscribe: (listener) => runtimeManager.subscribe(listener),
    loadedChatId: () => runtimeManager.getLoadedChatId(),
    story: () => runtimeManager.getStory(),
    storyId: () => runtimeManager.getCachedSnapshot().storyId,
    activeCheckpointId: () => runtimeManager.getCachedSnapshot().activeCheckpointId,
    ended: () => storyEnded(runtimeManager.getCachedSnapshot().memory?.chapters),
    loading: () => runtimeManager.getCachedSnapshot().status === CHAT_LOADING_STATUS,
    notify: () => runtimeManager.notify(),
  }));
  runtimeDisposers.push(onChatWrite((write) => void runtimeManager.chatSave.recordWrite(write)));
  const journalInstallWrite = (save: SettingsWrite) => void journalSettingsWrite(
    save.summary,
    save.label,
    save.evidence,
    scopeToOpenChat(currentChat),
    (summary, note) => runtimeManager.noteRecap(summary, note),
  );
  runtimeDisposers.push(onWizardSessionSave(journalInstallWrite));
  runtimeDisposers.push(onSettingsWrite(journalInstallWrite));
};

const windowAccess = (): WindowAccess => settledWindowAccess(
  () => (Array.isArray(getContext().chat) ? getContext().chat : []),
  (from, to) => getChatWindow(from, to),
  DIRECTOR_WINDOW_MESSAGES,
);

export const RUNTIME_GLOBALS = [
  "storyOrchestratorScheduler", "storyOrchestratorLoreEvidence", "storyOrchestratorLore", "storyOrchestratorJudge",
  "storyOrchestratorLiveSuite", "storyOrchestratorScanGating", "storyOrchestratorStoryLore",
  "storyOrchestratorSpikes", "storyOrchestratorTalk", "storyOrchestratorAgendaProposals", "storyOrchestratorPrefixDrift",
  "storyOrchestratorCopierFilter", "storyOrchestratorChunkTrim",
] as const;

export function startRuntime() {
  if (started) return runtimeManager;
  started = true;
  runtimeDisposers.push(subscribeTraceEvents((kind) => runtimeManager.feedback?.generation(kind)));
  runtimeDisposers.push(startSaveWatcherSurface());
  runtimeDisposers.push(watchPendingWorldSaves());
  void loadHostOverrides().then(({ installHostOverrides }) => {
    const undo = installHostOverrides({ editorMerge: () => getGlobalSettings().worldInfo.editorMerge, regenerateOwnRows: () => getGlobalSettings().display.regenerateOwnRows });
    if (started) runtimeDisposers.push(...undo);
    else undo.forEach((dispose) => dispose());
  }).catch((error: unknown) => log.warn("the SillyTavern overrides did not load", error));
  runtimeDisposers.push(readGatingModeWith(() => getGlobalSettings().worldInfo.gatingMode));
  startScheduler(live, runtimeDisposers);
  void loadInlineComposer().then(() => { if (started) runtimeManager.notify(); });
  void loadGameComposer().then(() => { if (started) runtimeManager.notify(); });
  void loadChapterKit().then((kit) => {
    if (!started) return;
    try { runtimeDisposers.push(kit.registerChapterMacros(runtimeManager)); } catch (error) { log.warn("chapter macros unavailable", error); }
    runtimeManager.refreshMemoryInjection();
  });
  registerHostSurfaces();
  startWatches();
  const access = windowAccess();
  globalThis.storyOrchestratorScheduler = { nextReadWindow: () => live.scheduler?.nextReadWindow(readableLastId(String(getContext().chatId ?? ""), access.chatLastId())) ?? null };
  const judgeRuntime = startJudge(live, access);
  void import("./judgeHarness").then(({ createJudgeHarness }) => {
    if (started && runtimeManager.getJudge() === judgeRuntime) globalThis.storyOrchestratorJudge = createJudgeHarness(judgeRuntime);
  });
  startScene(live, runtimeDisposers, judgeRuntime, access);
  const generation = new GenerationLifecycle(isTurnMessageType);
  const lore = loreKit()?.startLore(runtimeDisposers, judgeRuntime, generation, access) ?? null;
  const copiers: { filter: CopierFilter | null; stopped: boolean } = { filter: null, stopped: false };
  runtimeDisposers.push(() => { copiers.stopped = true; copiers.filter?.dispose(); copiers.filter = null; });
  void import("./copierFilterHost").then(({ startCopierFilter }) => {
    if (copiers.stopped) return;
    copiers.filter = startCopierFilter(() => (runtimeManager.getEffectiveSettings().memory.copierFilter === false ? null : runtimeManager.copierView()));
    globalThis.storyOrchestratorCopierFilter = { intercept: () => copiers.filter?.intercept() };
  });
  startTalk(live, judgeRuntime, access, async (type, aborted) => {
    if (!aborted) copiers.filter?.intercept();
    await lore?.onIntercept(type, aborted);
  });
  runtimeDisposers.push(installDraftGuard(() => Boolean(getActiveGroup())));
  startKeepLastQuestion(runtimeDisposers);
  startPromptTrials(runtimeDisposers);
  globalThis.storyOrchestratorTalk = { chainPending: () => live.talk?.chainPending() ?? false };
  runtimeDisposers.push(watchVoiceChain(() => live.talk?.chainPending() ?? false));
  void import("./agendaProposalsHost").then(({ attachAgendaProposals }) => { if (started) globalThis.storyOrchestratorAgendaProposals = attachAgendaProposals(runtimeManager); });
  runtimeDisposers.push(() => runtimeManager.meanwhile.attach(null));
  attachGenerationObservers(live, runtimeDisposers, generation);
  privateInjectionUnsub = subscribeGenerationEvents(live, generation, lore, access.chatLastId, () => void startupLoad());
  // Versioned settings (loaded synchronously from a cache) are already in place,
  // so the gate opens now and the chat loads now; a page still fetching them opens it on the event.
  // Either way the load happens exactly once, because the gate resolves once.
  void settingsReady().then(() => {
    if (typeof document !== "undefined" && typeof getContext().eventSource?.on === "function") {
      mediaLoaded = true;
      void import("../image/start").then(({ startImage }) => { if (started) startImage(runtimeManager); }).catch((error: unknown) => featureFailed("Illustrations", error));
      void import("../sprites/start").then(({ startSprites }) => { if (started) startSprites(runtimeManager); }).catch((error: unknown) => featureFailed("Sprites", error));
      void import("../backdrop/start").then(({ startBackdrop }) => { if (started) startBackdrop(runtimeManager); }).catch((error: unknown) => featureFailed("Animated backdrop", error));
    }
    void Promise.all([import("./pluginVersionCheck"), import("./pluginVersionCheckHost")]).then(([check, host]) => (started
      ? check.checkPluginVersions(host.pluginVersionHostDeps((summary, detail) => runtimeManager.noteRecap(summary, detail, "status")))
      : [])).then(() => { if (started) runtimeManager.notify(); }).catch((error: unknown) => log.warn("plugin version check failed", error));
    void checkLibraryIndex(() => { if (started) runtimeManager.notify(); });
    if (runtimeManager.getSnapshot().ready) return;
    noteHostSettingsLoaded?.();
    void startupLoad();
  });
  return runtimeManager;
}

export function stopRuntime() {
  if (mediaLoaded) {
    void import("../image/start").then(({ stopImage }) => stopImage());
    void import("../sprites/start").then(({ stopSprites }) => stopSprites());
    void import("../backdrop/start").then(({ stopBackdrop }) => stopBackdrop());
  }
  mediaLoaded = false;
  bridge?.stop();
  bridge = null;
  runtimeManager.invalidateRuns();
  privateInjectionUnsub?.();
  privateInjectionUnsub = null;
  // Each one try/caught: a listener that throws on disposal must not strand the ones after it
  // still registered, which would leave exactly the double-dispatch this is here to prevent.
  for (const dispose of runtimeDisposers.splice(0)) {
    try {
      dispose();
    } catch (error) {
      log.warn("a runtime subscription failed to dispose", error);
    }
  }
  live.scheduler = null;
  live.talk = null;
  live.scene = null;
  live.typedJudge = null;
  globalThis.talkControlInterceptor = () => undefined;
  for (const name of RUNTIME_GLOBALS) Reflect.deleteProperty(globalThis, name);
  started = false;
}

export { runtimeManager };
export type { RuntimeManager } from "./runtimeManager";
