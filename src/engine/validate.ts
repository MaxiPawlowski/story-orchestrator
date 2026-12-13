import {
  STORY_ID_PATTERN, type Checkpoint, type NormalizedStory, type NormalizedTransition, type Quality, type Story,
  type Transition, type ValidationError,
} from "./schema";
import { isRecord } from "@utils/guards";
import { readFeaturePolicies } from "./featurePolicy";
import { addError, asString } from "./validate/common";
import { PLAYER_TURNS_KEY } from "./stretch";
import { buildReachability, readTransition, validateGate, validateLiteral } from "./validate/gates";
import { readCheckpoint, readRoster } from "./validate/checkpoints";
import { checkDiscoveries } from "./validate/discoveries";
import { resolveGuidanceMembers } from "./checkpointGuidance";
import { addBuiltinTensionQuality, addProgressQualities, readQuality } from "./validate/qualities";
import { readArcBridges, readStoryOptions } from "./validate/storyOptions";
import { checkLoreBindings } from "./validate/loreBindings";
import { checkPlaceBackgrounds } from "./validate/placeBackgrounds";
import { indexChapters, readChapters, readMemoryOptions } from "./validate/chapters";
import { indexCardFields, validateCardEffects } from "./cardFields";
import { readPlayer } from "./validate/player";
import { GAME_LAYER_LOADING, gameLayer, usesGameLayer, type GameLayer } from "./validate/gameLayer";
import { addActQualities } from "./socialActs";
import { checkRecapGates } from "./validate/recap";
import { checkPackBindings } from "./validate/illustrations";
import { compileDwell } from "./validate/dwell";

export { readChapters };

export const INTERMEDIATE_UNREACHABLE = "intermediate checkpoint has no reachable anchor beyond it";

const readHeader = (json: Record<string, unknown>, errors: ValidationError[]) => {
  const storyId = json.id === undefined ? undefined : asString(json.id)?.trim().toLowerCase();
  if (json.id !== undefined && (!storyId || !STORY_ID_PATTERN.test(storyId))) {
    addError(errors, "id", "id must be a slug: lowercase letters, digits, '-' or '_', starting alphanumeric, max 64 chars");
  }
  if (typeof json.title !== "string") addError(errors, "title", "title is required");
  if (typeof json.description !== "string") addError(errors, "description", "description is required");
  if (!Array.isArray(json.qualities)) addError(errors, "qualities", "qualities must be an array");
  if (!Array.isArray(json.checkpoints)) addError(errors, "checkpoints", "checkpoints must be an array");
  if (!Array.isArray(json.transitions)) addError(errors, "transitions", "transitions must be an array");
  if (!Array.isArray(json.roster)) addError(errors, "roster", "roster must be an array");
  return { storyId };
};

const indexUnique = <T,>(items: T[], keyOf: (item: T) => string, path: (index: number) => string, label: string, errors: ValidationError[]) => {
  const byKey: Record<string, T> = {};
  items.forEach((item, index) => {
    const key = keyOf(item);
    if (byKey[key]) addError(errors, path(index), `duplicate ${label} '${key}'`);
    byKey[key] = item;
  });
  return byKey;
};

interface GraphParts {
  checkpoints: Checkpoint[];
  transitions: Transition[];
  checkpointById: Record<string, Checkpoint>;
  qualityByKey: Record<string, Quality>;
  arcBridges: Array<{ arcMatch: string; anchor: string; amount: number }> | undefined;
}

const checkReferences = ({ checkpoints, transitions, checkpointById, qualityByKey, arcBridges }: GraphParts, errors: ValidationError[]) => {
  transitions.forEach((transition, index) => {
    if (!checkpointById[transition.from]) addError(errors, `transitions.${index}.from`, `unknown checkpoint '${transition.from}'`);
    if (!checkpointById[transition.to]) addError(errors, `transitions.${index}.to`, `unknown checkpoint '${transition.to}'`);
    validateGate(transition.gate, qualityByKey, `transitions.${index}.gate`, errors);
    if (transition.effects?.progress && !checkpointById[transition.effects.progress.anchor]) {
      addError(errors, `transitions.${index}.effects.progress.anchor`, `unknown anchor '${transition.effects.progress.anchor}'`);
    }
  });
  arcBridges?.forEach((bridge, index) => {
    if (!checkpointById[bridge.anchor] || checkpointById[bridge.anchor].type !== "anchor") {
      addError(errors, `arc_bridges.${index}.anchor`, `unknown anchor '${bridge.anchor}'`);
    }
  });
  checkpoints.forEach((checkpoint, checkpointIndex) => {
    Object.entries(checkpoint.state_snapshot ?? {}).forEach(([key, value]) => {
      const quality = qualityByKey[key];
      if (!quality) addError(errors, `checkpoints.${checkpointIndex}.state_snapshot.${key}`, `unknown quality '${key}'`);
      else validateLiteral(quality, value, `checkpoints.${checkpointIndex}.state_snapshot.${key}`, errors);
    });
  });
};

const checkIntermediates = (checkpoints: Checkpoint[], checkpointById: Record<string, Checkpoint>, reachableByCheckpoint: Record<string, string[]>, errors: ValidationError[]) => {
  checkpoints.forEach((checkpoint, index) => {
    if (checkpoint.type !== "intermediate") return;
    const reachableAnchors = reachableByCheckpoint[checkpoint.id]?.some((id) => checkpointById[id]?.type === "anchor");
    if (!reachableAnchors) addError(errors, `checkpoints.${index}`, INTERMEDIATE_UNREACHABLE);
  });
};

const orderOutgoing = (checkpoints: Checkpoint[], normalizedTransitions: NormalizedTransition[]) => {
  const outgoingByCheckpoint: Record<string, NormalizedTransition[]> = Object.fromEntries(checkpoints.map((checkpoint) => [checkpoint.id, []]));
  normalizedTransitions.forEach((transition) => outgoingByCheckpoint[transition.from]?.push(transition));
  Object.values(outgoingByCheckpoint).forEach((outgoing) => {
    outgoing.sort((left, right) => right.priority - left.priority || left.declarationIndex - right.declarationIndex);
  });
  return outgoingByCheckpoint;
};

const readList = <T,>(value: unknown, prefix: string, read: (entry: unknown, path: string, errors: ValidationError[]) => T | null, errors: ValidationError[]) =>
  (value as unknown[]).map((entry, index) => read(entry, `${prefix}.${index}`, errors)).filter((entry): entry is T => entry !== null);

type GameFields = Pick<NormalizedStory, "quests" | "milestones" | "widgets" | "codex" | "observations" | "life" | "patterns" | "echoes" | "lore_while">;

const gameFields = ({ quests, milestones, widgets, codex, observations, life, patterns, echoes, lore_while }: GameFields): Partial<NormalizedStory> => ({
  ...(lore_while ? { lore_while } : {}),
  ...(quests ? { quests } : {}), ...(milestones ? { milestones } : {}), ...(widgets ? { widgets } : {}), ...(codex ? { codex } : {}), ...(observations ? { observations } : {}),
  ...(life?.clock ? { clock: life.clock } : {}), ...(life ? { life } : {}), ...(patterns ? { patterns } : {}), ...(echoes ? { echoes } : {}),
});

const checkTurnsKey = (qualityByKey: Record<string, Quality>, errors: ValidationError[]): void => {
  const turns = qualityByKey[PLAYER_TURNS_KEY];
  if (turns && (turns.type !== "int" || turns.source !== "code")) addError(errors, "qualities", `${PLAYER_TURNS_KEY} must be an int with source code`);
};

const readLivingParts = (layer: GameLayer | null, json: Record<string, unknown>, errors: ValidationError[]) => {
  const living = layer?.living.readLiving(json.living, errors);
  const authored = readList(json.checkpoints, "checkpoints", readCheckpoint, errors);
  const checkpoints = living && layer?.living.needsLivingOpening(living, authored) ? [layer.living.livingOpening(living, json.chapters, json.talk_defaults), ...authored] : authored;
  const qualities = readList(json.qualities, "qualities", readQuality, errors);
  return { living, checkpoints, baseQualities: layer ? layer.living.addLivingQualities(living, qualities) : qualities };
};

export const parseStory = (json: unknown): NormalizedStory | ValidationError[] => {
  const errors: ValidationError[] = [];
  if (!isRecord(json)) return [{ path: "$", message: "story must be an object" }];
  const { storyId } = readHeader(json, errors);
  if (errors.length) return errors;
  const layer = gameLayer();
  if (!layer && usesGameLayer(json)) return [{ path: "$", message: GAME_LAYER_LOADING }];

  const { living, checkpoints, baseQualities } = readLivingParts(layer, json, errors);
  const authoredTransitions = readList(json.transitions, "transitions", readTransition, errors);
  const quests = layer?.readQuests(json.quests, errors);
  const milestones = layer?.readMilestones(json.milestones, errors);
  const codex = layer?.codex.readCodex(json.codex, errors);
  const observations = layer?.observations.readObservations(json.observations, errors);
  const patterns = layer?.patterns.readPatterns(json.patterns, errors);
  const polish = layer?.delivery.storyPolishPart(json, errors);
  const builtin = addBuiltinTensionQuality(addProgressQualities(baseQualities, checkpoints, errors), errors);
  const life = layer?.life.readLife(json, errors);
  const factions = layer?.factions.readFactions(json.factions, errors);
  const rumorNet = layer?.rumors.readRumors(json, errors);
  const rewarded = layer ? layer.codex.addCodexQualities(layer.life.addLifeQualities(layer.addRewardQualities(builtin, quests, errors), life, errors), codex, errors) : builtin;
  const coded = layer ? layer.observations.addObservationQualities(rewarded, observations, errors) : rewarded;
  const lived = layer ? layer.addCheckQualities(coded, checkpoints, errors, authoredTransitions) : coded;
  const factioned = layer ? layer.factions.addFactionQualities(lived, factions, (json.roster as unknown[]).filter(isRecord), errors) : lived;
  const acted = addActQualities(factioned, life, json, errors);
  const { transitions, qualities } = compileDwell(checkpoints, authoredTransitions, acted.qualities, errors);
  const options = readStoryOptions(json, errors);
  const features = readFeaturePolicies(json.features, (path, message) => addError(errors, path, message));
  const roster = readRoster(json.roster as Story["roster"], errors, layer?.delivery.deliveryNames(json));
  resolveGuidanceMembers(checkpoints, roster);
  const arcBridges = readArcBridges(json.arc_bridges, errors);
  const chapters = readChapters(json.chapters, errors);
  const memoryOptions = readMemoryOptions(json.memory, errors);

  const checkpointById = indexUnique(checkpoints, (checkpoint) => checkpoint.id, (index) => `checkpoints.${index}.id`, "checkpoint", errors);
  const qualityByKey = indexUnique(qualities, (quality) => quality.key, (index) => `qualities.${index}.key`, "quality", errors);
  const player = readPlayer(json.player, errors);
  const cardFieldByQuality = indexCardFields(roster, player, qualityByKey, errors);
  validateCardEffects({ checkpoints, qualityByKey, cardFieldByQuality }, errors);
  layer?.validateCardLayers(roster, player, errors);

  const starts = checkpoints.filter((checkpoint) => checkpoint.start);
  if (starts.length > 1) addError(errors, "checkpoints", "only one checkpoint may be start");
  if (!checkpoints.length) addError(errors, "checkpoints", "at least one checkpoint is required");
  const startCheckpointId = starts[0]?.id ?? checkpoints[0]?.id ?? "";

  checkReferences({ checkpoints, transitions, checkpointById, qualityByKey, arcBridges }, errors);
  checkPackBindings(options.illustrations?.packs, new Set(roster.map((member) => member.id)), new Set(Object.keys(checkpointById)), errors);
  const normalizedTransitions = transitions.map((transition, declarationIndex) => ({ ...transition, declarationIndex }));
  const reachableByCheckpoint = buildReachability(checkpoints, normalizedTransitions);
  checkIntermediates(checkpoints, checkpointById, reachableByCheckpoint, errors);
  checkTurnsKey(qualityByKey, errors);
  layer?.stretch.checkStretches(checkpoints, transitions, qualityByKey, errors);
  layer?.offers.checkOffers(checkpoints, transitions, qualityByKey, errors, quests);
  layer?.checkDisplays(qualities, json.checkpoints as unknown[], errors);
  layer?.checkStoryChecks(checkpoints, transitions, qualityByKey, errors);
  const game = quests ? layer?.expandRequires(quests, errors) : undefined;
  layer?.checkQuests(game, milestones, qualityByKey, new Set(roster.map((member) => member.id)), errors);
  checkRecapGates({ transitions, quests: game, milestones }, qualityByKey, errors, validateGate);
  layer?.life.checkLife(life, roster, qualityByKey, errors, Boolean(chapters?.length), checkpoints, startCheckpointId, authoredTransitions);
  layer?.factions.checkFactions({ factions, roster, qualityByKey, quests: game }, errors);
  layer?.situations.checkSituations({ quests: game, qualityByKey, roster, factions, codex, hasClock: Boolean(life?.clock) }, errors);
  layer?.rumors.checkRumors(rumorNet, { roster, qualityByKey, hasClock: Boolean(life?.clock), life }, errors);
  const widgets = layer?.readWidgets(json.widgets, { qualityByKey, qualities, checkpointIds: new Set(Object.keys(checkpointById)), checkpoints, transitions, roster, factions, quests: game }, errors);
  layer?.codex.checkCodex(codex, { checkpointById, qualityByKey, roster }, errors);
  checkDiscoveries(codex, checkpoints, errors);
  checkLoreBindings(options.requirements, { qualityByKey, codex }, errors);
  const placeBackgrounds = checkPlaceBackgrounds(options.place_backgrounds, qualityByKey, errors);
  const loreWhile = layer?.loreWhile.checkLoreWhile(layer.loreWhile.readLoreWhile(json.lore_while, errors), qualityByKey, errors);
  layer?.observations.checkObservations(observations, { checkpointById, qualityByKey, roster, codex }, errors);
  const carried = layer?.carry.readCarry(json, { storyId, qualityByKey, qualities, roster, transitions, checkpoints, quests: game, milestones, factions }, errors);
  layer?.living.checkLiving(living, checkpointById, roster, qualityByKey, errors);
  layer?.patterns.checkPatterns(patterns, { checkpointById, checkpoints, transitions, quests: game, milestones, chapters, roster, qualityByKey }, errors);
  const echoes = layer?.echoes.readEchoes(json.echoes, { roster, transitions, checkpoints, quests: game, milestones, qualityByKey, hasClock: Boolean(life?.clock) }, errors);
  const chapterIndex = indexChapters(chapters, checkpoints, errors);
  if (errors.length) return errors;

  return {
    ...(Object.keys(features).length ? { features } : {}),
    ...(storyId ? { id: storyId } : {}),
    title: json.title as string,
    description: json.description as string,
    ...(options.player_intro ? { player_intro: options.player_intro } : {}),
    ...(player ? { player } : {}),
    ...(Object.keys(cardFieldByQuality).length ? { cardFieldByQuality } : {}),
    ...(options.briefing ? { briefing: options.briefing } : {}),
    ...(options.reasoning ? { reasoning: options.reasoning } : {}),
    ...(options.illustrations ? { illustrations: options.illustrations } : {}),
    qualities,
    checkpoints,
    transitions,
    roster,
    ...(options.arc_template !== undefined ? { arc_template: options.arc_template } : {}),
    ...(arcBridges ? { arc_bridges: arcBridges } : {}),
    ...(options.requirements ? { requirements: options.requirements } : {}),
    ...(options.stagecraft ? { stagecraft: options.stagecraft } : {}),
    ...(options.scene_read ? { scene_read: options.scene_read } : {}),
    ...(options.lore_select ? { lore_select: options.lore_select } : {}),
    ...(options.house_rules ? { house_rules: options.house_rules } : {}),
    ...(options.talk_defaults ? { talk_defaults: options.talk_defaults } : {}),
    ...(options.backdrop_defaults ? { backdrop_defaults: options.backdrop_defaults } : {}),
    ...placeBackgrounds,
    ...(options.objective_block ? { objective_block: options.objective_block } : {}),
    ...(options.display ? { display: options.display } : {}),
    ...(chapters ? { chapters } : {}),
    ...(memoryOptions ? { memory: memoryOptions } : {}),
    ...(options.kind ? { kind: options.kind } : {}),
    ...gameFields({ quests: game, milestones, widgets, codex, observations, life, patterns, echoes, lore_while: loreWhile }), ...polish,
    ...(living ? { living } : {}), ...(factions ? { factions } : {}),
    ...(rumorNet ? { rumorNet } : {}),
    ...(acted.windows.length ? { socialActWindows: acted.windows } : {}),
    ...carried,
    startCheckpointId,
    checkpointById,
    outgoingByCheckpoint: orderOutgoing(checkpoints, normalizedTransitions),
    qualityByKey,
    reachableByCheckpoint,
    ...chapterIndex,
  };
};

export const parseStoryOrThrow = (json: unknown): NormalizedStory => {
  const parsed = parseStory(json);
  if (Array.isArray(parsed)) {
    throw new Error(parsed.map((error) => `${error.path}: ${error.message}`).join("; "));
  }
  return parsed;
};
