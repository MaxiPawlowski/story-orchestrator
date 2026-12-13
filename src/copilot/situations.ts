import { renderGateText, type GateNode, type PrimitiveValue, type Quality, type Quest, type QuestPressure, type Story } from "@engine/index";
import { nearestKey } from "@utils/levenshtein";
import { SITUATION_RECIPES, type SituationQuality, type SituationRecipe } from "./situationRecipes";

export { SITUATION_HOOKS, type SituationHook, type SituationRecipe } from "./situationRecipes";

export type SituationId = keyof typeof SITUATION_RECIPES;

export const SITUATIONS: Record<SituationId, SituationRecipe> = SITUATION_RECIPES;

export const SITUATION_IDS = Object.keys(SITUATION_RECIPES) as SituationId[];

export const isSituation = (value: unknown): value is SituationId => typeof value === "string" && Object.hasOwn(SITUATION_RECIPES, value);

export interface SituationWalk {
  resolution: string;
  values: Record<string, PrimitiveValue>;
}

export interface SituationSeed {
  recipe: SituationId;
  qualities: Quality[];
  quest: Quest;
  walks: SituationWalk[];
}

export interface SituationOptions {
  quest?: string;
  cast?: Record<string, string>;
}

const keyPrefix = (questId: string) => questId.replace(/-/g, "_");

const keyMap = (recipe: SituationRecipe, prefix: string) => {
  const local = new Map(recipe.qualities.map((quality) => [quality.key, quality.shared ? quality.key : `${prefix}_${quality.key}`]));
  return (key: string): string => local.get(key) ?? key;
};

const mapGate = (gate: GateNode, key: (local: string) => string): GateNode => {
  if ("all" in gate) return { all: gate.all.map((node) => mapGate(node, key)) };
  if ("any" in gate) return { any: gate.any.map((node) => mapGate(node, key)) };
  if ("not" in gate) return { not: mapGate(gate.not, key) };
  return { ...gate, q: key(gate.q), ...(Array.isArray(gate.v) ? { v: [...gate.v] } : {}) };
};

const toQuality = (quality: SituationQuality, key: string): Quality => ({
  key, type: quality.type, source: quality.source ?? "extractor", rubric: quality.rubric,
  ...(quality.values ? { values: [...quality.values] } : {}), ...(quality.monotonic ? { monotonic: true } : {}),
});

const authorNote = (recipe: SituationRecipe, cast: Record<string, string>): string => {
  const slots = recipe.slots.map((slot) => `${slot.role}: ${cast[slot.id] ?? "(not cast yet)"}`);
  return `From the ${recipe.title.toLowerCase()} recipe. Stakeholders: ${slots.join("; ")}.`;
};

export const SITUATION_PRESSURE_ID = "ignored";

const worsenedKey = (questId: string) => `${keyPrefix(questId)}_worsened`;

const worsenedQuality = (recipe: SituationRecipe, questId: string): Quality => ({
  key: worsenedKey(questId), type: "bool", source: "extractor", monotonic: true,
  rubric: `Whether the situation visibly got worse while nobody settled it: ${recipe.pressure}`,
});

const situationPressure = (recipe: SituationRecipe, questId: string): QuestPressure => ({
  id: SITUATION_PRESSURE_ID, label: "Left unsettled", max: 1,
  advance: [{ when: { q: worsenedKey(questId), op: "==", v: true } }], at: [{ value: 1, label: recipe.pressure }],
});

const castOf = (recipe: SituationRecipe, cast: Record<string, string> = {}): Record<string, string> =>
  Object.fromEntries(recipe.slots.filter((slot) => typeof cast[slot.id] === "string" && cast[slot.id].trim()).map((slot) => [slot.id, cast[slot.id].trim()]));

export const buildSituation = (id: SituationId, options: SituationOptions = {}): SituationSeed => {
  const recipe = SITUATIONS[id];
  const questId = options.quest?.trim() || recipe.prefix.replace(/_/g, "-");
  const key = keyMap(recipe, keyPrefix(questId));
  const gate = (node: GateNode) => mapGate(node, key);
  const cast = castOf(recipe, options.cast);
  const giver = cast.giver;
  const quest: Quest = {
    id: questId, title: recipe.questTitle, kind: "side", offered_when: gate(recipe.offered), visible_when: gate(recipe.accepted),
    steps: recipe.steps.map((step) => ({ text: step.text, done_when: gate(step.done_when) })),
    ...(giver ? { giver } : {}), ...(giver && recipe.promise ? { promise: true } : {}),
    author_note: authorNote(recipe, cast), pressures: [situationPressure(recipe, questId)],
    resolutions: recipe.resolutions.map((resolution) => ({
      id: resolution.id, label: resolution.label, when: gate(resolution.when), ...(resolution.from ? { from: [...resolution.from] } : {}),
      consequences: resolution.consequences.map((consequence) => ({ id: consequence.id, label: consequence.label, ...(consequence.when ? { when: gate(consequence.when) } : {}) })),
    })),
    ...(recipe.precedence ? { precedence: [...recipe.precedence] } : {}),
  };
  const offered = { [key(recipe.offered.q)]: recipe.offered.v as PrimitiveValue };
  const walks = recipe.resolutions.map((resolution) => ({
    resolution: resolution.id,
    values: { ...offered, ...Object.fromEntries(Object.entries(resolution.values).map(([local, value]) => [key(local), value])) },
  }));
  return { recipe: id, qualities: [...recipe.qualities.map((quality) => toQuality(quality, key(quality.key))), worsenedQuality(recipe, questId)], quest, walks };
};

const FIXTURE_BASE: Story = {
  title: "Situation recipe fixture", description: "An invented story holding one situation recipe on a fresh draft.",
  qualities: [], checkpoints: [{ id: "start", name: "Start", objective: "Begin.", type: "anchor", start: true }], transitions: [], roster: [],
};

export const situationFixture = (id: SituationId): Story => {
  const seed = buildSituation(id);
  return { ...FIXTURE_BASE, id: `situation-${id}`, title: `${FIXTURE_BASE.title}: ${SITUATIONS[id].title}`, qualities: seed.qualities, quests: [seed.quest] };
};

export const renderSituation = (id: SituationId): string => {
  const recipe = SITUATIONS[id];
  const seed = buildSituation(id);
  const keys = seed.qualities.map((quality) => quality.key).join(", ");
  const endings = recipe.resolutions.map((resolution, index) => {
    const when = seed.quest.resolutions?.[index]?.when;
    const from = resolution.from ? ` (from ${resolution.from.join("/")})` : "";
    return `- ${resolution.id}${from}: "${resolution.label}". Costs: ${resolution.cost}. Aftermath: ${resolution.hook}. Closes on ${when ? renderGateText(when) : "?"}, e.g. ${resolution.evidence}`;
  });
  return [
    `Situation ${id}: ${recipe.title}. Use when ${recipe.when}.`,
    `Stakeholders: ${recipe.slots.map((slot) => `${slot.id} (${slot.role})`).join(", ")}.`,
    `Pressure if ignored (pressures.${SITUATION_PRESSURE_ID}): ${recipe.pressure}`,
    "Endings:", ...endings,
    `applySituation adds the quest "${seed.quest.id}" and keys ${keys}; rename the invented content to the story's own.`,
  ].join("\n");
};

export const situationIndex = (): string => SITUATION_IDS.map((id) => `${id} (${SITUATIONS[id].title})`).join(", ");

export const readSituation = (recipe: unknown): string => {
  const typed = typeof recipe === "string" ? recipe.trim().toLowerCase() : "";
  if (isSituation(typed)) return renderSituation(typed);
  const index = `Situation recipes: ${situationIndex()}.`;
  if (!typed) return `${index} Read one by id, then applySituation.`;
  const near = nearestKey(typed, SITUATION_IDS);
  return `No situation recipe "${typed}"${near ? ` (did you mean "${near}"?)` : ""}. ${index}`;
};
