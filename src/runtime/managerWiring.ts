import type { EngineState, NormalizedStory, NormalizedTransition, StoryEngine } from "@engine/index";
import type { ExtraGateSource, ModelCall, ParsedDelta, SchedulerJob, SharedReadAudit } from "@extraction/index";
import { agencyRecovery, playerTurnIds } from "./agencyRecovery";
import { setRecordSwitch } from "./recordSwitch";
import { setAgendaSwitch } from "./agendaSwitch";
import { pressuresOn, setSituationSwitches, situationsOn } from "./situationSwitch";
import { setPushSwitch } from "./checkPush";
import { setPendingSwitch } from "./checkPending";
import type { coordinatorHosts } from "./coordinatorHosts";
import { CopilotCoordinator } from "./coordinators/copilotCoordinator";
import { ExpansionCoordinator } from "./coordinators/expansionCoordinator";
import { ExtractionCoordinator } from "./coordinators/extractionCoordinator";
import { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { PacingCoordinator } from "./coordinators/pacingCoordinator";
import { StagecraftCoordinator, type StagecraftCoordinatorDeps } from "./coordinators/stagecraftCoordinator";
import { createWarden, establishedFacts } from "./continuity";
import { encounterOffers } from "@generation/paths";
import { enabledCharacterIds, rosterMemberName } from "./roster";
import { createCuratorFilter } from "./curatorFilter";
import { loreEligibility } from "./loreRoute";
import { createNearDups } from "./createNearDups";
import { loreEvidence } from "./worldInfoEvidence";
import type { JudgeRuntime } from "./judge";
import { rereadReportingHidden } from "./hiddenReread";
import type { JournalRecordKind } from "./journal";
import { requestBudgetFor } from "./requestBudget";
import { pacingTrials } from "./stuckLeads";
import { getGlobalSettings } from "./settingsStore";
import { curatorQuiet } from "./sidePassCadence";
import { heldStoppedReply } from "./stoppedReply";
import type { RollbackDeps } from "./rollback";
import type { StoryUpdateDeps } from "./storyUpdate";
import { observationKit } from "./observationRecords";
import type { RunOwnership } from "./runToken";
import type { LoadedStory, RuntimeExtras } from "./types";
import { loadWizardSession, saveWizardSession } from "./wizardSessions";
import type { InnerBeatHost } from "./innerBeatHost";
import { loadInnerRender, shownRows } from "@memory/index";
import { getPlayerName } from "@services/STAPI";
import { storyEnded } from "./chapterPort";
import { createNarratorSheetPort } from "./narratorSheetPort";
import { createDeliveryPort } from "./deliveryPort";
import { createCuePort } from "./cuePort";
import { createEchoPort } from "./echoPort";
import { resolveFeatures } from "./featureResolve";
import { hasOpenGroup } from "./persistence";
import { createGamePort } from "./gamePort";
import { landedMeanwhile } from "./agendaProposals";
import { createMeanwhilePort } from "./meanwhilePort";
import type { EffectsApplier } from "./effectsApplier";
import { wireLiving } from "./livingWiring";
import { createPromisePort } from "./promisePort";
import { createWitnessPort } from "./witnessPort";
import { createMentionPort } from "./mentionPort";
import { createRumorPort, rumorRevision } from "./rumorPort";
import { beginRun } from "./runToken";
import { fnv1a } from "./hash";
import { createRecapPort } from "./recapPort";
import { createPatternsPort, patternHints, patternResting, reconcilePatternsOnUpdate } from "./patternsPort";
import { createCarryActions } from "./carryPort";
import { wireSpeech } from "./speechWiring";
import { createSkipPort } from "./skipPort";
import { gameLayer } from "@engine/validate/gameLayer";
import { readMemoryFor } from "./readMemoryPort";
import { checkpointAwayLine } from "./scenePlace";
import { lookaheadOf } from "./lookaheadView";

const reconcileWith = (read: () => RuntimeExtras) => (previous: NormalizedStory, next: NormalizedStory): void => {
  const extras = read();
  extras.observations = observationKit()?.reconcile(extras.observations, previous, next) ?? extras.observations;
  extras.cues = gameLayer()?.cues.reconcileCues(extras.cues, previous, next) ?? extras.cues;
  extras.echoes = gameLayer()?.echoes.reconcileEchoes(extras.echoes, previous, next) ?? extras.echoes;
};

export const restingTexts = <T extends { text: string }>(memory: MemoryCoordinator, rows: readonly T[]): T[] => shownRows(rows, memory.injector.restingFilter());

export interface ManagerPort {
  view: { getStory: () => NormalizedStory | null; getState: () => EngineState | null; hosts: typeof coordinatorHosts };
  lifecycle: { persist: () => Promise<void>; notify: () => void; ownership: RunOwnership; model: ModelCall };
  engine: StoryEngine;
  loaded: () => LoadedStory | null;
  extras: () => RuntimeExtras;
  judge: () => JudgeRuntime | null;
  setStatus: (status: string) => void;
  unsaved: () => boolean;
  firedTransitions: () => NormalizedTransition[];
  gateSources: () => ExtraGateSource[];
  enqueueExtractorDeltas: (accepted: ParsedDelta[], window: { from: number; to: number }, origin: string) => void;
  commitBoundary: () => Promise<unknown>;
  replaceStory: (story: NormalizedStory) => void;
  fireSceneBreakReplies: (breakAt: number) => Promise<void>;
  sceneBreakListeners: Set<(audit: SharedReadAudit, collect?: SchedulerJob[]) => void>;
  arcResolvedListeners: Set<(arcIds: string[]) => void>;
  journal: (kind: JournalRecordKind, summary: string, note?: string) => void;
  announce: (text: string) => Promise<void>;
  rollback: Pick<RollbackDeps, "journal" | "context" | "refreshRequirements" | "reapplyCheckpoint" | "notices" | "onApplied">;
  storyUpdate: Pick<StoryUpdateDeps, "swapStory" | "restart" | "journal">;
  effects: () => EffectsApplier;
}

function wirePromises(port: ManagerPort, memory: MemoryCoordinator) {
  const { view, engine } = port;
  const promises = createPromisePort({
    ...view, extras: port.extras, chatId: () => view.hosts.chat.chatId(), storyId: () => port.loaded()?.record.id,
    chatWindow: (from, to) => view.hosts.chat.chatWindow(from, to), chatRows: () => view.hosts.chat.chatRows(),
    historyFloor: () => (port.loaded() ? engine.historyFrom().messageId : null), playerName: () => getPlayerName(),
    journal: (summary, note) => port.journal("author", summary, note), refresh: () => memory.updateInjection(),
    visibleFrom: () => memory.chapters.visibleFrom(view.hosts.chat.chatId()),
  });
  memory.injector.addPrivateSource((rosterId) => promises.reminder(rosterId));
  return promises;
}

function wireMentions(port: ManagerPort, memory: MemoryCoordinator) {
  const mentions = createMentionPort({
    getStory: port.view.getStory, extras: port.extras, chatRows: () => port.view.hosts.chat.chatRows(),
    offeredTo: (rosterId, messageId) => memory.injector.offeredTo(rosterId, messageId), stampUsed: (ids, at) => memory.stampUsed(ids, at),
    refresh: () => memory.updateInjection(), persist: () => { void port.lifecycle.persist(); },
  });
  memory.injector.setMentions(() => mentions.held());
  memory.injector.setPlaces(() => port.extras().extraction.places);
  return mentions;
}

function wireSituations(port: ManagerPort, memory: MemoryCoordinator) {
  const features = () => resolveFeatures(getGlobalSettings(), port.loaded()?.story ?? null, port.extras().overrides);
  setSituationSwitches({ situations: () => features().situations.enabled, pressures: () => features().situationPressures.enabled });
  port.engine.usePressureSwitch(pressuresOn);
  memory.injector.addPrivateSource((rosterId) => {
    const story = port.loaded()?.story;
    if (!story?.quests?.some((quest) => quest.stakeholders?.length) || !situationsOn()) return [];
    return gameLayer()?.situations.stakeholderLines(story, port.view.getState()?.blackboard.values ?? {}, rosterId) ?? [];
  });
}

const engagementSources = (port: ManagerPort, memory: MemoryCoordinator) => () => ({
  ...port.extras(), story: port.view.getStory(), log: port.engine.stateLog, scrub: memory.injector.restingFilter(), pressuresOn: pressuresOn(),
});

function wirePatterns(port: ManagerPort, memory: MemoryCoordinator) {
  const { view, engine, lifecycle } = port;
  const on = () => port.extras().memory.settings.patterns !== false;
  engine.useQuestSwitch(() => resolveFeatures(getGlobalSettings(), port.loaded()?.story ?? null, port.extras().overrides).questResolutions.enabled);
  const agendas = () => resolveFeatures(getGlobalSettings(), port.loaded()?.story ?? null, port.extras().overrides).agendas.enabled;
  engine.useAgendaSwitch(agendas);
  setAgendaSwitch(agendas);
  setRecordSwitch((story, overrides) => resolveFeatures(getGlobalSettings(), story, overrides).storyRecord.enabled);
  wireSituations(port, memory);
  setPushSwitch(() => resolveFeatures(getGlobalSettings(), port.loaded()?.story ?? null, port.extras().overrides).checkPush.enabled);
  setPendingSwitch(() => resolveFeatures(getGlobalSettings(), port.loaded()?.story ?? null, port.extras().overrides).checkPending.enabled);
  return {
    port: createPatternsPort({
      engine, loaded: port.loaded, extras: port.extras, enabled: on, persist: lifecycle.persist, notify: lifecycle.notify, refresh: () => memory.updateInjection(),
    }),
    hints: () => (on() ? patternHints(port.loaded()?.story ?? null, port.extras().patterns, port.loaded() ? engine.serialize() : null,
      patternResting(enabledCharacterIds(view.getStory(), view.hosts.roster), memory.injector.restingFilter())) : []),
    reconcile: (next: NormalizedStory) => {
      const extras = port.extras();
      const reconciled = reconcilePatternsOnUpdate(extras.patterns, next);
      if (reconciled === extras.patterns) return;
      extras.patterns = reconciled;
      port.journal("author", "story patterns changed", `live partial matches dropped for: ${reconciled?.partial.join(", ") || "removed patterns"}`);
    },
  };
}

function wireRumors(port: ManagerPort, memory: MemoryCoordinator) {
  const { view, engine } = port;
  const rumors = createRumorPort({
    getStory: view.getStory, values: () => view.getState()?.blackboard.values ?? null, extras: port.extras, chatId: () => view.hosts.chat.chatId(),
    storyId: () => port.loaded()?.record.id, enabledIds: () => enabledCharacterIds(view.getStory(), view.hosts.roster),
    revisionAt: (messageId) => rumorRevision(view.hosts.chat.chatWindow(messageId, messageId).messages, fnv1a),
    historyFloor: () => (port.loaded() ? engine.historyFrom().messageId : null), epistemic: () => memory.activeEpistemic(),
    refresh: () => memory.updateInjection(), heldKey: () => memory.injector.heldSecretsKey(),
    resync: () => { void memory.syncWorldInfo(beginRun(port.lifecycle.ownership)); },
    persist: () => { void port.lifecycle.persist(); }, notify: () => port.lifecycle.notify(), journal: (summary, note) => port.journal("author", summary, note),
  });
  memory.injector.addPrivateSource((rosterId) => rumors.lines(rosterId));
  memory.injector.addDisclosureSource(() => rumors.disclosures());
  return rumors;
}

function wireDelivery(port: ManagerPort, memory: MemoryCoordinator) {
  const { view } = port;
  const delivery = createDeliveryPort({
    story: () => port.loaded()?.story ?? null, values: () => view.getState()?.blackboard.values ?? null, rows: () => view.hosts.chat.chatRows(),
    switches: () => {
      const feature = resolveFeatures(getGlobalSettings(), port.loaded()?.story ?? null, port.extras().overrides).delivery;
      return { enabled: feature.enabled, repetition: feature.controls.repetition?.value === true, openers: feature.controls.openers?.value === true };
    },
    refresh: () => memory.updateInjection(),
  });
  memory.injector.addPrivateSource((rosterId) => delivery.lines(rosterId), { active: () => delivery.active(), perDraft: (rosterId) => delivery.delivers(rosterId) });
  return delivery;
}

function wireCues(port: ManagerPort, memory: MemoryCoordinator) {
  const cues = createCuePort(port, memory);
  memory.injector.addPrivateSource((id) => cues.lines(id), cues);
  return cues;
}

function wireInner(port: ManagerPort, memory: MemoryCoordinator, pacing: () => PacingCoordinator) {
  let innerHost: InnerBeatHost | null = null;
  let innerLoad: Promise<InnerBeatHost> | null = null;
  const loadInner = () => (innerLoad ??= loadInnerRender().then(() => import("./innerBeatHost"))
    .then(({ innerBeatHostFor }) => (innerHost = innerBeatHostFor(port, memory, pacing(), () => getGlobalSettings().sidePass.innerWait))));
  const running = new Set<Promise<unknown>>();
  const track = <T>(work: Promise<T>): Promise<T> => {
    running.add(work);
    void work.catch(() => undefined).then(() => running.delete(work));
    return work;
  };
  const inner = {
    due: () => port.extras().memory.settings.innerBeat === true && Boolean(port.view.getStory()),
    run: () => track((async () => (await loadInner()).run())()),
    playerLine: () => (inner.due() ? track((async () => (await loadInner()).playerLine())()) : Promise.resolve(0)),
    prepare: (rosterId: string) => track((async () => {
      if (!inner.due()) return false;
      await (await loadInner()).prepare(rosterId);
      return true;
    })()),
    pending: (): Promise<unknown> | null => (running.size ? Promise.all(running) : null),
    beatFor: (rosterId: string) => innerHost?.beatFor(rosterId) ?? "",
  };
  return inner;
}

function storyUpdateDepsFor(port: ManagerPort, expansion: ExpansionCoordinator, living: StoryUpdateDeps["living"], reconcile: (next: NormalizedStory) => void): StoryUpdateDeps {
  const { view, lifecycle, engine } = port;
  return {
    ...port.storyUpdate, getLoaded: () => port.loaded(), getState: () => (port.loaded() ? engine.serialize() : null),
    getHistory: () => (port.loaded() ? engine.serializeHistory() : null),
    mergeStory: (raw, base) => expansion.mergedStoryOrBase(raw, base), ownership: lifecycle.ownership, living,
    chatOpen: () => Boolean(view.hosts.chat.chatId()),
    groupOpen: hasOpenGroup,
    reconcileExtras: reconcileWith(port.extras),
    reconcile,
  };
}

const wireSkip = (port: ManagerPort, pacing: PacingCoordinator, speech: ReturnType<typeof wireSpeech>, game: ReturnType<typeof createGamePort>) =>
  createSkipPort(port, { direct: (member, text) => pacing.armDirection(member, text), speech: speech.speech, outcomePending: () => game.outcomeBlock() !== null });

const stagecraftLore = (port: ManagerPort, memory: MemoryCoordinator): NonNullable<StagecraftCoordinatorDeps["lore"]> => ({
  facts: () => restingTexts(memory, memory.getFacts()).map((fact) => fact.text),
  roster: () => (port.view.getStory()?.roster ?? []).map(rosterMemberName),
  eligibility: () => loreEligibility(),
  nearDups: (subjects, entries) => createNearDups(port.view.hosts.vectors, subjects, entries),
  quiet: () => getGlobalSettings().sidePass.cadence && curatorQuiet(port.extras().stagecraft, port.extras().ui.authorView === true),
});

export function wireCoordinators(port: ManagerPort) {
  const { view, lifecycle, engine } = port;
  const memory: MemoryCoordinator = new MemoryCoordinator({
    ...view,
    historyFloor: () => (port.loaded() ? engine.historyFrom().messageId : null),
    getMemory: () => port.extras().memory,
    setMemory: (next) => { port.extras().memory = next; },
    getFiredTransitions: () => port.firedTransitions(),
    getExpansionGateSources: () => port.gateSources(),
    enqueueExtractorDeltas: (accepted, window, origin) => port.enqueueExtractorDeltas(accepted, window, origin),
    enqueueMechanical: (deltas) => engine.enqueue({ source: "mechanical", blackboardVersionSum: 0, deltas }),
    ...lifecycle,
    judge: () => port.judge(),
    getScene: () => port.extras().judge.scene,
    rereadWindow: rereadReportingHidden(
      () => view.hosts.chat.chatRows(), (summary, note) => port.journal("author", summary, note), (window, reason) => extraction.runNow(undefined, reason, window),
    ),
    unsaved: () => port.unsaved(),
    beatFor: (rosterId) => inner.beatFor(rosterId),
    meanwhile: (rosterId) => landedMeanwhile(port.extras().agendaProposals, rosterId),
    journal: (summary, note) => port.journal("story", summary, note),
    authorNote: (summary, note) => port.journal("author", summary, note),
    chapterHost: {
      closeScene: (to) => extraction.closeSceneAt(to), announce: (text) => port.announce(text),
      journal: (summary, note) => port.journal("chapter", summary, note), playerName: () => getPlayerName(),
    },
  });
  const promises = wirePromises(port, memory), mentions = wireMentions(port, memory);
  const rumors = wireRumors(port, memory), { port: patterns, ...patternsWiring } = wirePatterns(port, memory);
  const witness = createWitnessPort({ getStory: view.getStory, extras: port.extras, enabledIds: () => enabledCharacterIds(view.getStory(), view.hosts.roster) });
  memory.injector.addPrivateSource((rosterId) => gameLayer()?.carry.carryKnownLines(port.extras().carry, rosterId) ?? []);
  const narrator = createNarratorSheetPort({
    story: () => port.loaded()?.story ?? null, state: () => (port.loaded() ? engine.serialize() : null), log: () => (port.loaded() ? engine.stateLog : []),
    chatId: () => view.hosts.chat.chatId(), refresh: () => memory.updateInjection(),
    hints: patternsWiring.hints,
  });
  memory.injector.addPrivateSource((rosterId) => narrator.lines(rosterId));
  const delivery = wireDelivery(port, memory), cues = wireCues(port, memory), echoes = createEchoPort(port, memory, cues);
  const carry = createCarryActions(port, () => memory.updateInjection());
  const inner = wireInner(port, memory, () => pacing);
  const refusing = () => {
    const loaded = port.loaded();
    const state = loaded ? engine.serialize() : null;
    const turns = playerTurnIds(view.hosts.chat.chatRows());
    return agencyRecovery(loaded?.story ?? null, state, loaded ? engine.stateLog : [], port.extras().extraction.audits, turns);
  };
  const expansion: ExpansionCoordinator = new ExpansionCoordinator({
    ...view,
    getStoryRaw: () => port.loaded()?.record.raw,
    getExpansion: () => port.extras().expansion,
    getCanon: () => memory.canon.getCanon(),
    getFactTexts: () => restingTexts(memory, memory.getFacts()).map((fact) => fact.text),
    replaceStory: (story) => port.replaceStory(story),
    judge: () => port.judge(),
    getSceneRead: () => port.extras().judge.scene,
    refusing: () => refusing() !== null,
    setStatus: (status) => port.setStatus(status),
    ...lifecycle,
  });
  const extraction: ExtractionCoordinator = new ExtractionCoordinator({
    ...view,
    getExtraction: () => port.extras().extraction,
    memory,
    getFiredTransitions: () => port.firedTransitions(),
    getExpansionGateSources: () => port.gateSources(),
    enqueueExtractorDeltas: (accepted, window, origin) => port.enqueueExtractorDeltas(accepted, window, origin),
    commitBoundary: () => port.commitBoundary(),
    fireSceneBreakReplies: (breakAt) => port.fireSceneBreakReplies(breakAt),
    emitSceneBreak: (audit, collect) => port.sceneBreakListeners.forEach((listener) => listener(audit, collect)),
    emitArcsResolved: (arcs) => { if (port.loaded() && arcs.length) port.arcResolvedListeners.forEach((listener) => listener(arcs.map((arc) => arc.id))); },
    setStatus: (status) => port.setStatus(status),
    judge: () => port.judge(),
    requestBudget: (role) => requestBudgetFor(role),
    spikes: () => getGlobalSettings().spikes, promises, witness, journal: (summary, note) => port.journal("story", summary, note), heldReply: heldStoppedReply,
    truth: () => ({ rows: () => view.hosts.chat.chatRows(), roster: view.getStory()?.roster ?? [], on: port.extras().memory.settings.truthAuthority !== false,
      nameSources: (rows, to) => { const chatId = view.hosts.chat.chatId(); return import("./sourcedNamesHost").then((kit) => kit.readNameIndex(port.loaded()?.record.raw,
        view.getStory(), rows, to, port.extras().stagecraft.overlay ?? [], chatId)); } }),
    ...lifecycle,
  });
  const speech = wireSpeech(port);
  const pacing = new PacingCoordinator({
    ...view,
    leadLength: speech.leadLength,
    getStateLog: () => engine.stateLog,
    getEncounters: (stretchId) => encounterOffers(port.extras().expansion.entries, stretchId),
    getTensionTarget: () => engine.activeCheckpoint?.tension_target,
    getTension: () => port.extras().tension,
    setTension: (next) => { port.extras().tension = next; },
    getPacing: () => port.extras().pacing, ...pacingTrials(view, memory, engagementSources(port, memory)),
    placeAway: () => checkpointAwayLine(view.getStory(), view.getState()?.activeCheckpointId ?? null, port.extras().extraction.places,
      view.getState()?.blackboard.values ?? {}, memory.injector.restingFilter()),
    ended: () => storyEnded(port.extras().memory.chapters ?? []),
    onHoldChange: lifecycle.notify,
    nearExits: () => lookaheadOf({ story: view.getStory(), state: view.getState(), pendingTo: port.loaded() ? engine.pendingTransition()?.to ?? null : null, scene: port.extras().judge.scene }),
  });
  const stagecraft = new StagecraftCoordinator({
    ...view,
    overlay: { rows: () => port.extras().stagecraft.overlay ?? [], setRows: (overlay) => { port.extras().stagecraft = { ...port.extras().stagecraft, overlay }; } },
    getStagecraft: () => port.extras().stagecraft,
    setStagecraft: (next) => { port.extras().stagecraft = next; },
    getCanon: () => memory.canon.getCanon(),
    getOpenArcs: () => restingTexts(memory, memory.getOpenArcs().map((text) => ({ text }))).map((arc) => arc.text),
    restatesSecret: (text) => text.trim() !== "" && memory.injector.restingFilter()(text).trim() !== text.trim(),
    filterEntries: createCuratorFilter(() => port.judge()),
    warden: createWarden(() => port.judge(), view, {
      facts: () => restingTexts(memory, establishedFacts(memory.injector.sharedRows(port.extras().memory.entries), memory.getLedger(), memory.boundProvenance(), port.extras().memory.conflicts)),
      nudgeActive: () => copilot.getActiveNudge() !== null,
      lore: (replyMessageId) => loreEvidence.firedLore(replyMessageId),
      group: () => {
        const story = view.getStory();
        const enabled = new Set(enabledCharacterIds(story, view.hosts.roster));
        return (story?.roster ?? []).filter((member) => enabled.has(member.id)).map(rosterMemberName);
      },
    }),
    lore: stagecraftLore(port, memory),
    journal: (summary, note) => port.journal("stagecraft", summary, note),
    ...lifecycle,
  });
  const copilot: CopilotCoordinator = new CopilotCoordinator({
    ...view,
    getSettings: () => port.extras().copilot,
    getCanon: () => memory.canon.getCanonAt(view.getState()?.activeCheckpointId ?? null),
    ...lifecycle,
    wizardSession: (key) => loadWizardSession(key),
    saveWizardSession: (session) => saveWizardSession(session),
    openChat: () => String(view.hosts.chat.chatId() ?? "") || null,
  });
  const game = createGamePort({ engine, loaded: port.loaded, extras: port.extras, effects: port.effects, ownership: lifecycle.ownership, persist: lifecycle.persist, notify: lifecycle.notify });
  const recap = createRecapPort({ engine, loaded: port.loaded, extras: port.extras, persist: lifecycle.persist, notify: lifecycle.notify });
  const meanwhile = createMeanwhilePort({
    ...view, extras: port.extras, ownership: lifecycle.ownership, updateInjection: () => memory.updateInjection(),
    journal: (summary, note) => port.journal("author", summary, note), persist: lifecycle.persist, notify: lifecycle.notify,
  });
  const living = wireLiving({
    view, lifecycle, engine, loaded: port.loaded, extras: port.extras, memory, expansion, replaceStory: (story) => port.replaceStory(story),
    refused: () => refusing()?.checkpointName ?? null, journal: port.journal, judge: port.judge, chatRows: () => view.hosts.chat.chatRows(), promiseHooks: () => promises.hooks(),
    chatId: () => (view.hosts.chat.chatId() ? String(view.hosts.chat.chatId()) : null), enabledIds: () => enabledCharacterIds(view.getStory(), view.hosts.roster),
  });
  const rollbackDeps: RollbackDeps = {
    ...port.rollback, engine, memory, stagecraft, pacing, ownership: lifecycle.ownership, revalidateExpansion: () => expansion.revalidateInserted(),
    restoreExpansion: (boundary) => expansion.restoreStaledAfter(boundary), restoreLiving: (boundary, run) => living.restoreAfterRollback(boundary, run),
    livingMovedAfter: (boundary) => living.movedAfter(boundary), extras: () => port.extras(),
    persist: lifecycle.persist, notify: lifecycle.notify, setStatus: (status) => port.setStatus(status),
  };
  const storyUpdateDeps = storyUpdateDepsFor(port, expansion, living, patternsWiring.reconcile);
  return {
    memory, expansion, extraction, pacing, stagecraft, copilot, inner, game, meanwhile, living, rollbackDeps, storyUpdateDeps, recap, patterns, promises, witness, rumors, mentions,
    carry, narrator, delivery, cues, echoes, polish: { port, memory }, speech, effects: port.effects, skip: wireSkip(port, pacing, speech, game), readMemory: readMemoryFor(port.extras, memory),
  };
}
