import {
  PRESSURE_KEY_PREFIX, discoveryRef, isCommitKey, isPressureKey, isStoryTimeKey, isTimeRule, pressureAtKey, pressureKey, pressureRules, pressureTimeKey, pressureWasKey,
  type Faction, type Quality, type Quest, type RosterMember, type StoryCodex, type ValidationError,
} from "../schema";
import { Blackboard } from "../blackboard";
import { evaluateGate, gateLeaves } from "../gates";
import { questEndings } from "../quests";
import { addError } from "./common";
import { validateGate } from "./gates";
import { checkSet, questReservedKeys } from "./quests";
import { isTimeKey } from "./factions";

export const PRESSURE_WRITE_CONFLICT = "pressure-write-conflict";
export const PRESSURE_TALK_ALONE = "pressure-moves-on-talk";

const code = (key: string, rubric: string, extra: Partial<Quality>): Quality => ({ key, type: "int", source: "code", rubric, ...extra });

export const pressureQualities = (quests: readonly Quest[] | undefined): Quality[] => (quests ?? []).flatMap((quest) => (quest.pressures ?? []).flatMap((pressure) => [
  code(pressureKey(quest.id, pressure.id), `How far ${pressure.label ?? quest.title} has gone, moved only by its authored rules`,
    { range: [0, pressure.max], step_rule: { step: 1, min: 0, max: pressure.max, start: 0 } }),
  ...pressureRules(pressure).map(({ rule, index }) => (isTimeRule(rule)
    ? code(pressureTimeKey(quest.id, pressure.id, index), `The story time this pressure's rule ${index} last counted`, {})
    : { key: pressureWasKey(quest.id, pressure.id, index), type: "bool" as const, source: "code" as const, rubric: `Whether this pressure's rule ${index} held at the last reply` })),
  ...pressure.at.map((threshold) => code(pressureAtKey(quest.id, pressure.id, threshold.value), `The boundary this pressure first reached ${threshold.value}`, { latching: true })),
]));

export const addPressureQualities = (qualities: Quality[], quests: readonly Quest[] | undefined, errors: ValidationError[]): Quality[] => {
  const compiled = pressureQualities(quests);
  if (!compiled.length) return qualities;
  qualities.forEach((quality, index) => {
    if (quality.key.startsWith(PRESSURE_KEY_PREFIX)) addError(errors, `qualities.${index}.key`, `keys starting ${PRESSURE_KEY_PREFIX} are kept for quest pressures`);
  });
  const seen = new Set(qualities.map((quality) => quality.key));
  compiled.forEach((quality) => {
    if (seen.has(quality.key)) addError(errors, "quests", `two pressures compile to the key ${quality.key}: rename a quest or a pressure`);
    seen.add(quality.key);
  });
  return [...qualities, ...compiled.filter((quality, index) => compiled.findIndex((other) => other.key === quality.key) === index && !qualities.some((own) => own.key === quality.key))];
};

export interface SituationCheckInput {
  quests: readonly Quest[] | undefined;
  qualityByKey: Record<string, Quality>;
  roster: ReadonlyArray<Pick<RosterMember, "id">>;
  factions: readonly Faction[] | undefined;
  codex: StoryCodex | undefined;
  hasClock: boolean;
}

const turnPaced = (key: string): boolean => isTimeKey(key) && !isStoryTimeKey(key);

const factExists = (codex: StoryCodex | undefined, ref: string): boolean => {
  const parsed = discoveryRef(ref);
  return Boolean(parsed && codex?.[parsed.page]?.some((entry) => entry.id === parsed.entry && entry.facts.some((fact) => fact.id === parsed.fact)));
};

const writtenElsewhere = (quests: readonly Quest[]): Map<string, { literal: boolean; quest: string }[]> => {
  const writes = new Map<string, { literal: boolean; quest: string }[]>();
  for (const quest of quests) {
    for (const ending of questEndings(quest, true)) {
      for (const consequence of ending.consequences) {
        for (const [key, write] of Object.entries(consequence.set ?? {})) writes.set(key, [...(writes.get(key) ?? []), { literal: typeof write !== "object", quest: quest.id }]);
      }
    }
  }
  return writes;
};

const checkStakeholders = (quest: Quest, path: string, input: SituationCheckInput, errors: ValidationError[]) => {
  const members = new Set(input.roster.map((member) => member.id));
  const factions = new Set((input.factions ?? []).map((faction) => faction.id));
  (quest.stakeholders ?? []).forEach((holder, index) => {
    if (!members.has(holder.who) && !factions.has(holder.who)) addError(errors, `${path}.stakeholders.${index}.who`, `'${holder.who}' is not a roster id or a faction id`);
  });
  (quest.discoveries ?? []).forEach((ref, index) => {
    if (!factExists(input.codex, ref)) addError(errors, `${path}.discoveries.${index}`, `'${ref}' is not a fact in the codex`);
  });
  if (new Set(quest.discoveries ?? []).size !== (quest.discoveries ?? []).length) addError(errors, `${path}.discoveries`, "a discovery is listed twice");
};

const checkRules = (pressure: NonNullable<Quest["pressures"]>[number], path: string, input: SituationCheckInput, errors: ValidationError[]) => {
  const start = new Blackboard({ qualityByKey: input.qualityByKey }).entries();
  const field = (index: number) => (index < pressure.advance.length ? `advance.${index}` : `recede.${index - pressure.advance.length}`);
  pressureRules(pressure).forEach(({ rule, index }) => {
    const at = `${path}.${field(index)}`;
    if (isTimeRule(rule)) {
      if (!input.hasClock) addError(errors, `${at}.every`, "a story-time rule needs the story clock (clock); without it story time never moves");
      return;
    }
    validateGate(rule.when, input.qualityByKey, `${at}.when`, errors);
    const paced = gateLeaves(rule.when).find((leaf) => turnPaced(leaf.q));
    if (paced) addError(errors, `${at}.when`, `${PRESSURE_TALK_ALONE}: a pressure never moves on talk alone, and ${paced.q} counts replies or waiting; use story time ({every}) or an event`);
    if (evaluateGate(rule.when, { get: (key) => start[key] })) addError(errors, `${at}.when`, "this rule's gate holds before anything happens, so it would count at once");
  });
};

const checkThresholds = (pressure: NonNullable<Quest["pressures"]>[number], path: string, input: SituationCheckInput,
  reserved: ReadonlySet<string>, elsewhere: ReturnType<typeof writtenElsewhere>, errors: ValidationError[]) => {
  const values = pressure.at.map((threshold) => threshold.value);
  values.forEach((value, index) => { if (values.indexOf(value) !== index) addError(errors, `${path}.at.${index}.value`, `two thresholds at ${value}`); });
  pressure.at.forEach((threshold, index) => {
    const at = `${path}.at.${index}`;
    Object.entries(threshold.set ?? {}).forEach(([key, write]) => {
      if (isPressureKey(key)) return addError(errors, `${at}.set.${key}`, "a threshold never moves a pressure: give the other pressure a rule on this threshold's key");
      if (isCommitKey(key)) return addError(errors, `${at}.set.${key}`, "a threshold is the world moving on, never a promise or a commitment");
      const clash = (elsewhere.get(key) ?? []).find((other) => other.literal || typeof write !== "object");
      if (clash) addError(errors, `${at}.set.${key}`, `${PRESSURE_WRITE_CONFLICT}: quest '${clash.quest}' also writes ${key} as a consequence; give each its own key`);
    });
    checkSet(Object.fromEntries(Object.entries(threshold.set ?? {}).filter(([key]) => !isPressureKey(key) && !isCommitKey(key))), at, input.qualityByKey, reserved, true, errors);
  });
};

export const checkSituations = (input: SituationCheckInput, errors: ValidationError[]) => {
  const quests = input.quests ?? [];
  if (!quests.some((quest) => quest.stakeholders?.length || quest.discoveries?.length || quest.pressures?.length)) return;
  const reserved = questReservedKeys(quests);
  const elsewhere = writtenElsewhere(quests);
  quests.forEach((quest, index) => {
    const path = `quests.${index}`;
    checkStakeholders(quest, path, input, errors);
    const ids = (quest.pressures ?? []).map((pressure) => pressure.id);
    (quest.pressures ?? []).forEach((pressure, at) => {
      const where = `${path}.pressures.${at}`;
      if (ids.indexOf(pressure.id) !== at) addError(errors, `${where}.id`, `duplicate pressure '${pressure.id}'`);
      if (pressure.visible_when) validateGate(pressure.visible_when, input.qualityByKey, `${where}.visible_when`, errors);
      checkRules(pressure, where, input, errors);
      checkThresholds(pressure, where, input, reserved, elsewhere, errors);
    });
  });
};
