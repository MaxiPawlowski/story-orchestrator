import { appliedConsequences, type BoundaryLogEntry, type BoundaryResult, type NormalizedStory, type StoryEngine } from "@engine/index";
import { gameLayer } from "@engine/validate/gameLayer";
import { loreWhileMoved, loreWhileWorldInfo } from "@engine/loreWhile";
import type { EarnedEffects, EffectsApplier } from "./effectsApplier";
import { beginRun, type RunOwnership } from "./runToken";
import { checkOutcomeBlock, checkRecordsAt, createChecks, recordChecks } from "./storyCheckDraws";
import { checkPendingBlock, checkPendingOn } from "./checkPending";
import { createObservations, observationKit } from "./observationRecords";
import { stagedPath } from "./worldInfoGates";
import { outcomeAnchor, regeneratingMessage } from "./regeneration";
import type { LoadedStory, RuntimeExtras } from "./types";

export interface GamePortDeps {
  engine: StoryEngine;
  loaded: () => LoadedStory | null;
  extras: () => RuntimeExtras;
  effects: () => EffectsApplier;
  ownership: RunOwnership;
  persist: () => Promise<void>;
  notify: () => void;
}

const consequencesLanded = (story: NormalizedStory, entry: BoundaryLogEntry): EarnedEffects[] => appliedConsequences(story, entry.after.blackboard.values)
  .filter((item) => item.consequence.effects && entry.before.blackboard.values[item.key] === undefined)
  .map((item) => ({
    kind: "quest" as const, id: `${item.questId}:${item.resolutionId}:${item.consequence.id}`,
    name: (story.quests ?? []).find((quest) => quest.id === item.questId)?.title ?? item.questId, effects: item.consequence.effects ?? {},
  }));

const agendaLanded = (story: NormalizedStory, entry: BoundaryLogEntry): EarnedEffects[] => (story.life
  ? gameLayer()?.life.landedSteps(story, entry.before.blackboard.values, entry.after.blackboard.values) ?? [] : [])
  .flatMap((landed) => (landed.step.effect
    ? [{ kind: "agenda" as const, id: landed.ref, name: landed.agendaId, effects: landed.step.effect }] : []));

const commitmentsKept = (story: NormalizedStory, entry: BoundaryLogEntry): EarnedEffects[] => (story.life
  ? gameLayer()?.life.keptCommitments(story, entry.before.blackboard.values, entry.after.blackboard.values) ?? [] : [])
  .flatMap(({ memberId, commitment }) => (commitment.effect ? [{ kind: "commitment" as const, id: `${memberId}:${commitment.id}`, name: commitment.id, effects: commitment.effect }] : []));

const loreWhileLanded = (story: NormalizedStory, entry: BoundaryLogEntry): EarnedEffects[] =>
  (loreWhileMoved(story, entry.before.blackboard.values, entry.after.blackboard.values)
    ? [{ kind: "lore-while" as const, id: `lore_while@${String(entry.boundary)}`, name: "lore_while", effects: { world_info: loreWhileWorldInfo(story, entry.after.blackboard.values) } }] : []);

const pressuresLanded = (story: NormalizedStory, entry: BoundaryLogEntry): EarnedEffects[] => (story.quests?.some((quest) => quest.pressures?.length)
  ? gameLayer()?.situations.landedThresholds(story, entry.before.blackboard.values, entry.after.blackboard.values) ?? [] : [])
  .flatMap((item) => (item.threshold.effects
    ? [{
      kind: "pressure" as const, id: `${item.quest.id}:${item.pressure.id}:${item.threshold.value}`, name: item.pressure.label ?? item.quest.title, effects: item.threshold.effects,
    }] : []));

export function createGamePort(deps: GamePortDeps) {
  const dispatch = async (story: NormalizedStory, landed: EarnedEffects[], entry: BoundaryLogEntry) => {
    const run = beginRun(deps.ownership);
    const path = stagedPath(deps.engine.checkpointPath, deps.engine.serialize().stagedFrom);
    const at = { checkpointId: null, boundary: entry.boundary, messageId: entry.context.lastMessageId };
    await deps.effects().applyEarnedEffects(story, landed, deps.extras(), entry.after.blackboard.values, path, at, run);
    if (!run.stillOwns()) return;
    await deps.persist();
    if (run.stillOwns()) deps.notify();
  };
  return {
    onBoundary(result: BoundaryResult, chatId: string | null) {
      const loaded = deps.loaded();
      const entry = deps.engine.stateLog.at(-1);
      if (!loaded || !entry || entry.boundary !== result.boundary) return;
      const storyId = loaded.story.id ?? loaded.record.id;
      const ids = chatId && storyId ? { chatId, storyId } : null;
      const records = checkRecordsAt(loaded.story, ids, entry);
      const kit = observationKit();
      const noticed = kit?.recordsAt(loaded.story, ids, entry) ?? [];
      const extras = deps.extras();
      const checks = records.length ? recordChecks(extras.checks ?? createChecks(), records) : extras.checks;
      const observations = kit && noticed.length ? kit.record(extras.observations ?? createObservations(), noticed) : extras.observations;
      if (checks !== extras.checks || observations !== extras.observations) {
        if (checks) extras.checks = checks;
        if (observations) extras.observations = observations;
        void deps.persist();
        deps.notify();
      }
      const landed = [...consequencesLanded(loaded.story, entry), ...agendaLanded(loaded.story, entry), ...commitmentsKept(loaded.story, entry), ...loreWhileLanded(loaded.story, entry),
        ...pressuresLanded(loaded.story, entry)];
      if (landed.length) void dispatch(loaded.story, landed, entry);
    },
    outcomeBlock: (): string | null => {
      const loaded = deps.loaded();
      if (!loaded) return null;
      const anchor = outcomeAnchor(deps.engine.stateLog, regeneratingMessage(), deps.engine.serialize().lastMessageId);
      return checkOutcomeBlock(loaded.story, deps.extras().checks?.records ?? [], anchor);
    },
    pendingBlock: (): string | null => {
      const loaded = deps.loaded();
      return loaded ? checkPendingBlock(loaded.story, deps.engine.serialize(), checkPendingOn()) : null;
    },
  };
}