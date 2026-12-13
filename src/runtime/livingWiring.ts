import { parseStory } from "@engine/storyParser";
import { isValidationErrorList, type EngineState, type NormalizedStory, type StoryEngine } from "@engine/index";
import type { ModelCall } from "@extraction/index";
import { getPlayerName, profileExists } from "@services/STAPI";
import { announceChanceDraw } from "./chance";
import { LivingPort } from "./livingPort";
import type { ExpansionCoordinator } from "./coordinators/expansionCoordinator";
import type { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import type { JournalRecordKind } from "./journal";
import { livingInputs } from "./livingInputs";
import { directorTruth } from "./truthAuthority";
import type { JudgeRuntime } from "./judge";
import type { RunOwnership } from "./runToken";
import { findStoryRecord, saveStoryRecord } from "./storyLibrary";
import { getGlobalSettings } from "./settingsStore";
import { resolveRoute } from "./passProfiles";
import { LIVING_LOCAL_REFUSALS, pausedAfterRefusals } from "./sidePassCadence";
import type { RouteResolution } from "@extraction/modelRoute";
import { storyRecordOn } from "./recordSwitch";
import { pressuresOn } from "./situationSwitch";
import { DIRECTOR_CRITIC_TIMEOUT_MS } from "@judge/policy";
import type { LoadedStory, RuntimeExtras } from "./types";

export interface LivingWiring {
  view: { getStory: () => NormalizedStory | null; getState: () => EngineState | null };
  lifecycle: { persist: () => Promise<void>; notify: () => void; ownership: RunOwnership; model: ModelCall };
  engine: StoryEngine;
  loaded: () => LoadedStory | null;
  extras: () => RuntimeExtras;
  memory: MemoryCoordinator;
  expansion: ExpansionCoordinator;
  replaceStory: (story: NormalizedStory) => void;
  refused: () => string | null;
  journal: (kind: JournalRecordKind, summary: string, note?: string) => void;
  judge: () => JudgeRuntime | null;
  chatRows: () => unknown[];
  promiseHooks?: () => string[];
  chatId?: () => string | null;
  enabledIds?: () => string[];
}

const rebuildFailure = (parsed: ReturnType<typeof parseStory> | null): string => (parsed && isValidationErrorList(parsed) ? parsed[0]?.message ?? "" : "");

const divergence = () => import("@generation/living/divergence");

export const localRoute = (resolution: RouteResolution): boolean => resolution.ok && resolution.route?.kind === "profile" && resolution.source === "fallback";

export function wireLiving(wiring: LivingWiring): LivingPort {
  const { engine, expansion } = wiring;
  const paused = pausedAfterRefusals(LIVING_LOCAL_REFUSALS, (summary, note) => wiring.journal("story", summary, note));
  return new LivingPort({
    ...wiring.view, ...wiring.lifecycle,
    loaded: () => {
      const loaded = wiring.loaded();
      return loaded ? { raw: loaded.record.raw, hash: loaded.record.hash, storyId: loaded.record.id } : null;
    },
    getLiving: () => wiring.extras().living,
    setLiving: (next) => { wiring.extras().living = next; },
    setPlayedRaw: (raw) => {
      const loaded = wiring.loaded();
      const parsed = loaded ? parseStory(raw) : null;
      if (!loaded || !parsed || isValidationErrorList(parsed)) return void wiring.journal("story", "living story could not rebuild its graph", rebuildFailure(parsed));
      loaded.record = { ...loaded.record, raw };
      wiring.replaceStory(expansion.mergedStoryOrBase(raw, { ...parsed, id: loaded.record.id }));
    },
    playedRaw: (raw) => expansion.mergedRawOrBase(raw),
    pruneExpansion: (story) => expansion.pruneMissing(story),
    discardUnknownPending: () => engine.discardPendingUnknown(),
    ensureActive: () => engine.ensureActiveCheckpoint(),
    historyFloor: () => (wiring.loaded() ? engine.historyFrom().boundary : null),
    enabled: () => wiring.extras().stagecraft.settings.livingEnabled !== false,
    branching: () => wiring.extras().stagecraft.settings.branchingEnabled !== false,
    prefetch: () => wiring.extras().stagecraft.settings.prefetchEnabled !== false,
    paused: (frontierId, proposals) => getGlobalSettings().sidePass.cadence && localRoute(resolveRoute(getGlobalSettings().extraction, "authoring", profileExists))
      && paused(frontierId, proposals),
    recentTurns: async () => {
      const { windowLines, windowText } = await divergence();
      return windowText(windowLines(wiring.chatRows()));
    },
    chatRows: () => wiring.chatRows(),
    askDivergence: async (story, activeId) => {
      const judge = wiring.judge();
      if (!judge?.active("divergence")) return null;
      const { buildDivergenceRequest, DIVERGENCE_TIMEOUT_MS, divergenceScene, exitDescriptions, readDivergence, windowLines } = await divergence();
      const here = divergenceScene(story, activeId, wiring.view.getState()?.blackboard.values ?? {});
      const request = buildDivergenceRequest(exitDescriptions(story, activeId), windowLines(wiring.chatRows()), getPlayerName() || "the player", here);
      const summarize = (answers: Parameters<typeof readDivergence>[0]) => {
        const read = readDivergence(answers);
        return { fit: read?.p ?? "none", commits: read?.commits ?? "none" };
      };
      const result = await judge.ask("divergence", request, { timeoutMs: DIVERGENCE_TIMEOUT_MS, summarize });
      return readDivergence(result.answers);
    },
    director: () => {
      const judge = wiring.judge();
      const { livingLeads, livingCandidates } = getGlobalSettings().stagecraft;
      const flags = { leads: livingLeads !== false, candidates: livingCandidates !== false };
      if (!judge?.active("directorCritic")) return flags;
      return { ...flags, judgeCritic: async (request) => (await judge.ask("directorCritic", request, { timeoutMs: DIRECTOR_CRITIC_TIMEOUT_MS })).answers };
    },
    authorView: () => wiring.extras().ui.authorView,
    sealsOn: () => wiring.extras().memory.settings.chapters?.seal !== false,
    inputs: () => livingInputs({
      memory: wiring.memory, state: wiring.view.getState, refused: wiring.refused, playerName: () => getPlayerName(), promiseHooks: wiring.promiseHooks,
      enabledIds: wiring.enabledIds,
      namesUnknown: () => (texts) => directorTruth(wiring.view.getStory(), wiring.extras().memory, wiring.memory.canon.getCanon(), wiring.chatId?.() ?? null)?.(texts) ?? [],
    }),
    truthReady: async () => {
      const rows = wiring.chatRows(), chatId = wiring.chatId?.() ?? null;
      await import("./sourcedNamesHost").then((kit) => kit.readNameIndex(wiring.loaded()?.record.raw, wiring.view.getStory(), rows, rows.length - 1,
        wiring.extras().stagecraft.overlay ?? [], chatId));
    },
    saveRecord: (raw) => {
      const saved = saveStoryRecord(raw);
      if (isValidationErrorList(saved)) return { ok: false, reason: saved[0]?.message ?? "the story did not validate" };
      return { ok: true, id: saved.record.id, title: saved.record.title };
    },
    storyIdTaken: (id) => Boolean(findStoryRecord(id)),
    journal: (summary, note) => wiring.journal("story", summary, note),
    sceneIds: () => {
      const chatId = wiring.chatId?.();
      const storyId = wiring.loaded()?.record.id;
      return chatId && storyId ? { chatId, storyId } : null;
    },
    enabledIds: () => wiring.enabledIds?.() ?? [],
    choiceSources: () => {
      const extras = wiring.extras();
      return {
        log: engine.stateLog, refs: extras.recap?.refs ?? [], ledger: extras.effects?.ledger ?? [], echoes: extras.echoes ?? null, rumors: extras.rumors ?? null,
        recordOn: storyRecordOn(wiring.view.getStory(), extras.overrides), tension: extras.tension?.history ?? [], pressuresOn: pressuresOn(),
      };
    },
    sceneDrawn: (record) => {
      const ids = { chatId: wiring.chatId?.() ?? "", storyId: wiring.loaded()?.record.id ?? "" };
      announceChanceDraw({ kind: "scene", key: `scene:${record.frontierId}:${record.applied}`, boundary: record.plannedAt, unit: record.unit, ...ids });
    },
  });
}
