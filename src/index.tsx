import { useEffect, useState, useSyncExternalStore } from "react";
import { askHost } from "@runtime/askEntry";
import { traceLog } from "@runtime/traceLog";
import { Lazy, LAZY_FAILED_TEXT } from "@components/Lazy";
import { lazyRetry } from "@utils/lazyRetry";
import {
  currentChatOwner, fillChatInput, getAllCharacterNames, listBackgrounds, listPersonas, mountInlineHosts, openGroupMemberList,
  readProfileContextLimit, readProfilePresetName, showConfirmPopup, subscribeToHostEvents, toggleNavbarDrawer,
  type InlineHostSet,
} from "@services/STAPI";
import { workspaceNavigation } from "@runtime/workspaceNavigation";
import { modelsIntent, repairIntent, resumeIntent, storyPlayIntent } from "@runtime/workspaceRoutes";
import { readLastPage } from "@runtime/lastPage";
import { setInspectTarget } from "./components/drawer/inspectTarget";
import { revealSetting } from "@runtime/settingReveal";
import { storyPageFor } from "@runtime/drawerTab";
import { retryPipeline } from "@runtime/failedReplyState";
import type { WidgetDrawerTab } from "@engine/index";
import { inlinePresence } from "@runtime/presence";
import { createPresenceUi, openChatPanel, openPlay, openSheet, setPanel, toggleSheet, useSheet } from "./presenceUi";
import { castPanelShown } from "@runtime/chatPanels";
import { sheetTabs, type SheetTab } from "@runtime/storySheet";
import type { InlineLevel } from "@runtime/settingsModel";
import { requestGuide } from "@guide/request";
import { onTourRequest } from "@guide/tour/request";
import { contextLimitInvalidators, createContextLimitCache } from "@runtime/contextLimitCache";
import { getGlobalSettings, setGlobalSettings } from "@runtime/settingsStore";
import { type SettingsHost } from "./components/settings/SettingsPanel";
import ExtensionsBlock from "./components/settings/ExtensionsBlock";
import { DEFAULT_MAX_TOKENS, inputBudget } from "@extraction/index";
import { startRuntime, stopRuntime } from "@runtime/index";
import { loadGameLayer } from "@engine/validate/gameLayer";
import { loadStoryParser } from "@engine/storyParser";
import { loadRecapKit } from "@runtime/recapPort";
import { loadPatternsKit } from "@runtime/patternsPort";
import { loadTrialsKit } from "@runtime/trialsPort";
import { loadStylesheet } from "@runtime/stylesheet";
import { createMountRegistry } from "@utils/mountRegistry";
import { loadPersistedRuntime } from "@runtime/persistence";
import { branchFromOldest, continueFromBranch } from "@runtime/chatIdentity";
import { jumpToMessage } from "@runtime/messageJumpHost";
import { spriteInventory } from "@runtime/spriteStageHealth";
import { createLoreTokenSource } from "@runtime/loreTokenSource";
import type { RuntimeSnapshot, StoryLibraryRecord } from "@runtime/types";
import { chatUpdateOutcome, NO_CHAT_OPEN, type ChatSaveAnswer } from "@runtime/librarySave";
import { rekeyWizardSession } from "@runtime/wizardSessions";
import type { OneClickFix, ShowMe } from "@runtime/repair";
import { loadRepairKit } from "@runtime/repairPort";
import { loadTalkKit } from "@runtime/talkPort";
import { loadLoreKit } from "@runtime/lorePort";
import { loadCleanText } from "@memory/cleanContract";
import type { StudioOpenIntent } from "./studio/StudioModal";
import type { WizardHost } from "./studio/components/StudioCopilot";
import { type DriverController } from "@components/drawer/DriverPanel";
import HudStrip from "./components/drawer/HudStrip";
import type { InlineActions } from "./components/inline/InlineDetail";
import type { StoryDraft } from "./studio/draft";
import { buildReplaySource, type GateReplaySource } from "./studio/replaySource";
import type { FeatureWhere } from "@features/registry";
import { log } from "@utils/log";
import { applyHostStyle } from "@runtime/hostStyle";

const storyParser = loadStoryParser().catch((error) => log.warn("the story reader did not load", error));
const repairKit = loadRepairKit().catch((error) => log.warn("the setup checks did not load", error));
const talkKit = loadTalkKit().catch((error) => log.warn("speaker direction did not load", error));
const loreKit = loadLoreKit().catch((error) => log.warn("lore selection did not load", error));
const cleanTextKit = loadCleanText().catch((error) => log.warn("the clean read contract text did not load", error));
await loadStylesheet(() => import("./styles.css" as string), (message, error) => log.warn(message, error));
await loadGameLayer().catch((error) => log.warn("quests, checks and story panels did not load", error));
await loadRecapKit().catch((error) => log.warn("the consequences recap did not load", error));
await loadPatternsKit().catch((error) => log.warn("story patterns did not load", error));
await loadTrialsKit().catch((error) => log.warn("the memory and branch trials did not load", error));
await storyParser;
await repairKit;
await talkKit;
await loreKit;
await cleanTextKit;
const manager = startRuntime();
const loadDraft = () => import("./studio/draft");
const ui = createMountRegistry();
const syncHostStyle = () => applyHostStyle(document.documentElement, manager.getCachedSnapshot().ui);
syncHostStyle();
ui.add(manager.subscribe(syncHostStyle));

const contextLimits = createContextLimitCache({ limit: readProfileContextLimit, presetOf: readProfilePresetName });
ui.add(subscribeToHostEvents(contextLimitInvalidators(contextLimits)));

const memoryModelLimit = (profileId: string | null) => {
  const limit = contextLimits.read(profileId);
  return { ...limit, inputBudget: inputBudget(limit, DEFAULT_MAX_TOKENS).input };
};

ui.global("storyOrchestratorRuntime", manager);
ui.global("storyOrchestratorAsk", {
  ask: async (question: string, persona?: "player" | "author") => (await askHost()).askInChat(manager, question, persona),
});
ui.global("storyOrchestratorTrace", {
  export: async (turnId?: string) => {
    const chatId = traceLog.openChat();
    return (await import("@runtime/turnTraceView")).exportTrace(traceLog.dump(chatId), chatId, turnId);
  },
});
ui.global("storyOrchestratorFeedback", { ledger: () => manager.getFeedback(), chatId: () => manager.getLoadedChatId() });
void loadDraft().then(({ useDraftStore }) => ui.global("storyOrchestratorStudioDraft", useDraftStore));
void import("./studio/StudioModal").then(({ STUDIO_TAB_IDS, WIZARD_AGENT, WIZARD_CARDS, WIZARD_HARNESS }) => {
  ui.global("storyOrchestratorStudioTabs", STUDIO_TAB_IDS);
  ui.global("storyOrchestratorWizardAgent", { ...WIZARD_AGENT, resolveAgentHarness: WIZARD_HARNESS, readCharacterCardTexts: WIZARD_CARDS });
});

// One Studio for the whole extension: the settings panel and the drawer's author view are separate
// React roots, so the modal lives in its own root with a module-level open flag both can flip.
const studioListeners = new Set<() => void>();
let studioOpen = false;
let studioIntent: StudioOpenIntent | undefined;
const setStudioOpen = (next: boolean, intent?: StudioOpenIntent) => {
  if (next) workspaceNavigation.close();
  studioOpen = next;
  studioIntent = next ? intent : undefined;
  studioListeners.forEach((listener) => listener());
};

const loreTokens = createLoreTokenSource(
  (lorebook) => import("@runtime/loreTokenHost").then(({ readLoreTokens }) => readLoreTokens(lorebook)),
  () => { void loadDraft().then(({ setDiagnosticsContext }) => setDiagnosticsContext(studioDiagnostics())); },
);

const studioDiagnostics = () => ({
  worldInfoGating: getGlobalSettings().worldInfo.gatingMode,
  loreLifetime: getGlobalSettings().worldInfo.loreLifetime,
  loreEntries: loreTokens.entries,
  characterNames: getAllCharacterNames,
  backgroundNames: listBackgrounds,
  personaNames: listPersonas,
  spriteInventory,
});

const openStudio = async (intent?: StudioOpenIntent, storyId?: string) => {
  const { useDraftStore, setDiagnosticsContext } = await loadDraft();
  const snapshot = manager.getSnapshot();
  const active = snapshot.library.find((story) => story.id === (storyId ?? snapshot.storyId));
  const source = (active?.raw ?? manager.getPlayedStoryRaw()) as StoryDraft | null;
  const store = useDraftStore.getState();
  const resumable = store.dirty && store.sourceHash === (active?.hash ?? null);
  const resume = resumable && (await showConfirmPopup("You have an unsaved Studio draft for this story. Resume it?", { okButton: "Resume draft", cancelButton: "Start fresh" }));
  if (!resume) {
    if (source) store.loadDraft(source, active?.hash ?? null);
    else store.newDraft();
  }
  loreTokens.clear();
  setDiagnosticsContext(studioDiagnostics());
  setStudioOpen(true, intent);
};

// A brand-new story: the wizard starts from an empty draft, never from whatever this chat plays.
const openWizard = async () => {
  const { useDraftStore, setDiagnosticsContext } = await loadDraft();
  if (useDraftStore.getState().dirty && !(await showConfirmPopup("Start a new story? Your unsaved Studio draft will be discarded.", { okButton: "New story", cancelButton: "Keep editing" }))) return;
  useDraftStore.getState().newDraft();
  setDiagnosticsContext(studioDiagnostics());
  setStudioOpen(true, { tab: "copilot", stage: "qualities" });
};

// "Fix with wizard": the unmet requirements are the premise, so the author lands on the
// provisioning stage already knowing what is missing instead of re-describing it.
const openWizardForRequirements = async () => {
  const { requirements } = manager.getSnapshot();
  await openStudio({
    tab: "copilot",
    stage: "provisioning",
    missing: (await loadRepairKit()).provisionableMissing(requirements),
  });
};

const openGroup = () => {
  workspaceNavigation.close();
  const opened = openGroupMemberList();
  if (!opened.ok) window.toastr?.info?.(opened.reason, "Story Orchestrator");
};

const makeGroup = (storyId: string) => import("@runtime/makeGroupHost").then(({ makeGroupFor }) => makeGroupFor(manager, storyId));
const fixSetup = async (action: OneClickFix): Promise<string | null> => {
  if (action.kind === "make-group") workspaceNavigation.close();
  const { createSetupFixes } = await import("./setupFixes");
  const message = await createSetupFixes(manager).fixSetup(action);
  if (message && !workspaceNavigation.read()) window.toastr?.info?.(message, "Story Orchestrator");
  return message;
};

const showSetupTarget = (target: ShowMe) => {
  if (target.kind === "group-members") return openGroup();
  if (target.kind === "st-extensions") {
    workspaceNavigation.close();
    openExtensionsDrawer();
    window.setTimeout(() => openInlinePanel(document.querySelector<HTMLElement>(target.selector), "center"), 250);
    return;
  }
  revealSetting(target.id);
};

const studioFailed = (error: unknown) => {
  log.warn("the Studio could not open", error);
  setStudioOpen(false);
  window.toastr?.info?.(LAZY_FAILED_TEXT, "Story Orchestrator");
};

const launch = (open: () => Promise<unknown>) => () => void open().catch(studioFailed);

const wizardHost: WizardHost = {
  environment: (draft) => manager.getProvisioningEnvironment(draft),
  applyProvisioning: (op, draft) => manager.applyProvisioning(op, draft),
  recheckCard: (op, avatar, draft) => manager.recheckCreatedCard(op, avatar, draft),
  readEntry: (lorebook, comment) => manager.readProvisioningEntry(lorebook, comment),
  loadSession: (key) => manager.getWizardSession(key),
  saveSession: (session) => manager.saveWizardSession(session),
  rekeySession: (from, to) => { void rekeyWizardSession(from, to); },
};

// Saving from the chat that is playing this story is the one automatic library→chat path
// (spec addendum §Story identity); every other chat keeps its pinned copy.
// The chat half of one save vocabulary. The library half is the Studio's; this returns
// only what happened HERE, so the two events never read as one sentence.
const applySavedStory = async (record: StoryLibraryRecord): Promise<ChatSaveAnswer> => {
  if (!currentChatOwner()) return NO_CHAT_OPEN;
  if (manager.getSnapshot().storyId !== record.id) return null;
  return chatUpdateOutcome(await manager.applyStoryUpdate(record));
};

const readReplaySource = (): GateReplaySource | null => {
  const storyId = manager.getSnapshot().storyId;
  const source = buildReplaySource(storyId, manager.getStory(), storyId ? loadPersistedRuntime(storyId)?.engineHistory ?? null : null);
  return source ? { ...source, jump: (messageId) => { setStudioOpen(false); void jumpToChatMessage(messageId); } } : null;
};


const inlineActions: InlineActions = {
  run: (action) => {
    if (action.kind === "pin-fact") void manager.setMemoryPinned(action.id, action.pinned);
    else if (action.kind === "lock-fact") void manager.memoryActions.setMemoryLocked(action.id, action.locked);
    else if (action.kind === "exclude-fact") void manager.excludeMemoryEntry(action.id);
    else if (action.kind === "curator-op") void manager.setCuratorOpDecision(action.proposalId, action.index, action.decision);
    else void manager.memoryActions.resolveMemoryConflict(action.key, action.keepId);
  },
  inspect: (messageId) => {
    setInspectTarget(messageId);
    setPanel("inspector", true);
  },
};

const StudioModal = lazyRetry(() => import("./studio/StudioModal"));
const InlineLayer = lazyRetry(() => import("./components/inline/InlineLayer"));
const InChatLayer = lazyRetry(() => import("./components/inchat/InChatLayer"));
let chipFilled = "";
const inChatActions = {
  fill: (text: string) => { const result = fillChatInput(text, chipFilled); if (result.ok) chipFilled = text; return result; },
  openSheet: (tab: "people" | "ideas") => openSheet(tab),
};
const ImageChatPanel = lazyRetry(() => import("./image/ImageChatPanel"));
const CastScenePanel = lazyRetry(() => import("./image/CastScenePanel"));
const BriefingHost = lazyRetry(() => import("./components/briefing/BriefingHost"));

const StudioHost = () => {
  const open = useSyncExternalStore(
    (listener) => { studioListeners.add(listener); return () => { studioListeners.delete(listener); }; },
    () => studioOpen,
  );
  const snapshot = useRuntimeSnapshot();
  if (!open) return null;
  return (
    <Lazy quiet onError={studioFailed}>
      <StudioModal
        onClose={() => setStudioOpen(false)}
        copilotEnabled={snapshot.copilot.enabled}
        runCopilotStage={(input) => manager.runCopilotStage(input)}
        agentModel={manager.model}
        askEnabled={snapshot.copilot.ask}
        onSaved={applySavedStory}
        wizardHost={wizardHost}
        intent={studioIntent}
        replay={studioIntent?.fromChat ? readReplaySource() : null}
      />
    </Lazy>
  );
};

const driverController: DriverController = {
  suggest: () => manager.runCopilotSuggest(),
  nudge: (text) => manager.setCopilotNudge(text),
  clearNudge: () => manager.clearCopilotNudge(),
  probe: async () => { await manager.runExtractionNow(undefined, "probe"); },
  advance: async (checkpointId) => { await manager.activateCheckpoint(checkpointId); },
  report: () => manager.runCopilotReport(),
  stepBack: () => manager.stepBackTransition(),
  resetQuality: async (key) => { await manager.resetQuality(key); },
};

const useRuntimeSnapshot = () => {
  const [snapshot, setSnapshot] = useState<RuntimeSnapshot>(() => manager.getCachedSnapshot());
  useEffect(() => {
    const unsubscribe = manager.subscribe(() => setSnapshot(manager.getCachedSnapshot()));
    return () => { unsubscribe(); };
  }, []);
  return snapshot;
};

const settingsHost: SettingsHost = {
  memoryModelLimit,
  recheckMemoryModel: () => contextLimits.invalidate(),
  openWizard: launch(openWizard),
  openStudio: launch(() => openStudio()),
  openWizardForRequirements: launch(openWizardForRequirements),
  revealSetting: (id) => revealSetting(id),
  repairCast: (action) => fixSetup(action),
  openGroup,
  openStory: () => openStoryWindow(),
  openAuthorView: () => void toggleAuthorView(true).then(() => openStoryWindow()),
  setAuthorView: (on) => void toggleAuthorView(on),
  showFeature: (where) => showFeature(where),
  makeGroup,
  fixGroupWithWizard: (storyId, missing) => void openStudio({ tab: "copilot", stage: "provisioning", missing: { personas: [], members: missing, lorebooks: [] } }, storyId),
  openPlay: (row) => { workspaceNavigation.close(); void openPlay(row); },
  openPanel: (panel) => {
    workspaceNavigation.close();
    if (panel === "guide") requestGuide();
    else if (panel === "help") setPanel("help", true);
    else openChatPanel(panel, manager.getCachedSnapshot());
  },
};

const SettingsRoot = () => {
  const snapshot = useRuntimeSnapshot();
  return <div id="story-orchestrator-settings">
    <ExtensionsBlock active={snapshot.ready} onOpenWorkspace={() => workspaceNavigation.open({ context: "orchestrator" })} onOpenSetup={openRepairStep} />
  </div>;
};

// Turning author view on is a one-way look behind the curtain for this chat: gates, future
// checkpoints and what the cast is hiding. Confirm before spoiling a story you may not have
// written (unresolved question, resolved yes).
const toggleAuthorView = async (next: boolean) => {
  if (next) {
    const ok = await showConfirmPopup(
      "Author view shows gates, upcoming checkpoints and what characters are hiding. That will spoil this story for you as a player. Show it anyway?",
      { okButton: "Show author view", cancelButton: "Keep playing" },
    );
    if (!ok) return;
  }
  manager.setUiSettings({ authorView: next });
};

// The player's Continue from here, and the author's branch cut at the history floor.
const branchAtFloor = async (messageId: number) => {
  const result = await branchFromOldest(messageId);
  if (!result.ok) window.toastr?.info?.(result.reason, "Story Orchestrator");
};
const continueBranch = () => continueFromBranch({ selectStory: (storyId) => manager.selectStory(storyId),
  note: (summary, detail) => manager.chatSave.note(summary, detail), markBranch: (origin) => manager.markBranch(origin) });

const Workspace = lazyRetry(() => import("./components/workspace/Workspace"));
const WorkspaceHost = () => {
  const intent = useSyncExternalStore(workspaceNavigation.subscribe, workspaceNavigation.read);
  const snapshot = useRuntimeSnapshot();
  if (!intent) return null;
  return <Lazy quiet><Workspace intent={intent} snapshot={snapshot} manager={manager} settingsHost={settingsHost} onClose={workspaceNavigation.close}
    onContinueBranch={continueBranch}
    imagePanel={<Lazy><ImageChatPanel manager={manager} snapshot={snapshot} /></Lazy>}
    castPanel={castPanelShown(snapshot) ? <Lazy><CastScenePanel manager={manager} snapshot={snapshot} /></Lazy> : null}
    drawerProps={{ snapshot, manager,
      driver: { context: snapshot.driver, activeNudge: snapshot.activeNudge, controller: driverController, recovery: snapshot.lastFired },
      onOpenSettings: openStorySettings, onEditStory: launch(() => openStudio({ fromChat: true })),
      onFixWithWizard: launch(openWizardForRequirements), onOpenRepair: openRepairStep, onNewStory: launch(openWizard),
      onShowMe: showSetupTarget, onFix: (action) => fixSetup(action),
      onBranchFromOldest: (messageId) => { workspaceNavigation.close(); void branchAtFloor(messageId); }, onJumpToMessage: (messageId) => void jumpToChatMessage(messageId),
    }} /></Lazy>;
};

const jumpToChatMessage = async (messageId: number) => {
  workspaceNavigation.close();
  const result = await jumpToMessage(messageId, manager.getSnapshot().chatJump);
  if (!result.ok) window.toastr?.info?.(result.reason, "Story Orchestrator");
};

const openStoryWindow = (tab?: WidgetDrawerTab) => workspaceNavigation.open(tab ? storyPageFor(tab) : storyPlayIntent());
const resumeStoryWindow = () => workspaceNavigation.open(resumeIntent(readLastPage(), manager.getCachedSnapshot().ui.authorView));

// The one missing setup step is always in one place (made settings install-wide), so the
// player surface points straight at it instead of describing it: ST's Extensions drawer, then our
// own inline drawer, then scroll it into view.
const openExtensionsDrawer = () => {
  const navToggle = document.querySelector<HTMLElement>("#extensions-settings-button .drawer-toggle");
  const navContent = document.getElementById("rm_extensions_block");
  if (navToggle && navContent && !navContent.classList.contains("openDrawer")) toggleNavbarDrawer(navToggle);
};

const openInlinePanel = (panel: HTMLElement | null, block: ScrollLogicalPosition) => {
  const inlineToggle = panel?.querySelector<HTMLElement>(".inline-drawer-toggle");
  const inlineContent = panel?.querySelector<HTMLElement>(".inline-drawer-content");
  if (inlineToggle && inlineContent && inlineContent.offsetParent === null) inlineToggle.click();
  window.setTimeout(() => panel?.scrollIntoView({ block, behavior: "smooth" }), 100);
};

const openStorySettings = () => workspaceNavigation.open(modelsIntent());

const showFeature = (where: FeatureWhere) => {
  if (where.workspace) { workspaceNavigation.open(where.workspace); return; }
  const id = where.selector.replace(/^#/, "");
  if (where.surface === "settings") {
    openStorySettings();
    window.setTimeout(() => revealSetting(id), 250);
  } else if (where.surface === "drawer") {
    openStoryWindow();
    window.setTimeout(() => revealSetting(id), 100);
  }
};

const openRepairStep = () => workspaceNavigation.open(repairIntent());

const HudMount = () => {
  const snapshot = useRuntimeSnapshot();
  const sheet = useSheet();
  const card = {
    tabs: sheetTabs(snapshot),
    openTab: (tab: SheetTab) => openSheet(tab),
    onRetry: () => { void retryPipeline(() => manager.retryExtraction()); },
    setLevel: (level: InlineLevel) => manager.setInlineSettings({ level }),
    skip: () => { void manager.skipAhead(); },
  };
  return <HudStrip snapshot={snapshot} onOpenStory={() => openStoryWindow()} onOpenSettings={openRepairStep} card={card} sheet={{ open: sheet.open, toggle: () => toggleSheet() }} />;
};

const mountTopBarDrawer = () => {
  const holder = document.getElementById("top-settings-holder");
  if (!holder || document.getElementById("so-drawer")) return Boolean(holder);
  const drawer = ui.element(document.createElement("div"));
  drawer.id = "so-drawer";
  drawer.className = "drawer";
  const toggle = document.createElement("div");
  toggle.className = "drawer-toggle drawer-header";
  toggle.setAttribute("role", "button");
  toggle.setAttribute("tabindex", "0");
  toggle.setAttribute("aria-label", "Open Story Orchestrator");
  const icon = document.createElement("div");
  icon.className = "drawer-icon fa-solid fa-route fa-fw closedIcon";
  icon.title = "Story Orchestrator";
  toggle.appendChild(icon);
  drawer.appendChild(toggle);
  const rightNav = document.getElementById("rightNavHolder");
  if (rightNav && rightNav.parentElement === holder) holder.insertBefore(drawer, rightNav);
  else holder.appendChild(drawer);
  ui.listen(toggle, "click", () => resumeStoryWindow());
  ui.listen(toggle, "keydown", (event) => { if (event instanceof KeyboardEvent && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); resumeStoryWindow(); } });
  return true;
};

const mountHud = () => {
  const formSheld = document.getElementById("form_sheld");
  if (!formSheld || document.getElementById("so-hud-root")) return Boolean(formSheld);
  const hudRoot = ui.element(document.createElement("div"));
  hudRoot.id = "so-hud-root";
  formSheld.insertBefore(hudRoot, formSheld.firstChild);
  ui.root(hudRoot, <HudMount />);
  return true;
};

const InlineMount = ({ hosts }: { hosts: InlineHostSet }) => {
  const snapshot = useRuntimeSnapshot();
  if (!snapshot.ready) return null;
  const presence = inlinePresence(snapshot.inline.level, snapshot.ui.authorView, snapshot.presence, snapshot.rolls);
  return <Lazy quiet>
    <InlineLayer view={snapshot.inline} hosts={hosts} actions={inlineActions} presence={presence} />
    {snapshot.inChat && <InChatLayer view={snapshot.inChat} hosts={hosts} actions={inChatActions} />}
  </Lazy>;
};

const presenceUi = createPresenceUi({
  manager, useSnapshot: useRuntimeSnapshot, showFeature: (where) => showFeature(where), openDrawer: openStoryWindow, openLast: resumeStoryWindow,
  jumpToMessage: (messageId) => void jumpToChatMessage(messageId),
  inspectActions: inlineActions, onOpenAuthor: () => workspaceNavigation.open({ context: "story", page: "author" }),
});

const mountInline = () => {
  if (document.getElementById("so-inline-root")) return true;
  const mounted = mountInlineHosts();
  if (!mounted.ok) return false;
  ui.add(() => mounted.hosts.dispose());
  const root = ui.element(document.createElement("div"));
  root.id = "so-inline-root";
  root.hidden = true;
  document.body.appendChild(root);
  ui.root(root, <InlineMount hosts={mounted.hosts} />);
  ui.global("storyOrchestratorInline", { attachTimes: () => mounted.hosts.attachTimes() });
  return true;
};

const BriefingRoot = () => (
  <Lazy fallback={null}><BriefingHost
    snapshot={useRuntimeSnapshot()}
    setUi={(patch) => manager.setUiSettings(patch)}
    onboardingSeen={() => getGlobalSettings().help.onboardingSeen}
    markOnboardingSeen={() => { setGlobalSettings({ help: { onboardingSeen: true } }); }}
    chooseIdentity={(request) => manager.playerSetup.choose(request)}
    carry={manager.carry}
  /></Lazy>
);

const mountBriefingHost = () => {
  if (document.getElementById("so-briefing-root")) return;
  const root = ui.element(document.createElement("div"));
  root.id = "so-briefing-root";
  document.body.appendChild(root);
  ui.root(root, <BriefingRoot />);
};

const mountStudioHost = () => {
  if (document.getElementById("so-studio-root")) return true;
  const root = ui.element(document.createElement("div"));
  root.id = "so-studio-root";
  document.body.appendChild(root);
  ui.root(root, <StudioHost />);
  return true;
};

const mount = (attempt = 0) => {
  const settingsRootContainer = document.getElementById("extensions_settings");
  if (settingsRootContainer && !document.getElementById("story-orchestrator-settings")) {
    const settingsRootElement = ui.element(document.createElement("div"));
    settingsRootContainer.appendChild(settingsRootElement);
    ui.root(settingsRootElement, <SettingsRoot />);
  }

  const drawerMounted = mountTopBarDrawer();
  const hudMounted = mountHud();
  if (!document.getElementById("so-workspace-root")) {
    const root = ui.element(document.createElement("div"));
    root.id = "so-workspace-root"; document.body.appendChild(root); ui.root(root, <WorkspaceHost />);
  }
  mountStudioHost();
  mountBriefingHost();
  presenceUi.mountPanels(ui);
  const inlineMounted = mountInline();

  if ((!settingsRootContainer || !drawerMounted || !hudMounted || !inlineMounted) && attempt < 50) {
    ui.timeout(() => mount(attempt + 1), 100);
  }
};

presenceUi.mountMarks(ui);
const coachDeps = { openStudio: () => void openStudio({ tab: "copilot" }), closeStudio: () => setStudioOpen(false), studioOpen: () => studioOpen };
ui.add(onTourRequest((request) => void import("./guide/tour/coachMount").then(({ openCoach }) => openCoach(ui, coachDeps, request))
  .catch((error) => { log.warn("the tour could not open", error); window.toastr?.info?.(LAZY_FAILED_TEXT, "Story Orchestrator"); })));

if (document.readyState === "loading") {
  ui.listen(document, "DOMContentLoaded", () => mount(), { once: true });
} else {
  ui.timeout(() => mount(), 0);
}

const stopExtension = () => {
  setStudioOpen(false);
  workspaceNavigation.close();
  ui.dispose();
  stopRuntime();
};

ui.global("storyOrchestratorStop", stopExtension);
