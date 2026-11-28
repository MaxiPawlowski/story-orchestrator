import {
  CHECK_COST_TEXT_MAX, CHECK_COSTS_MAX, CHECK_DICE_MAX, CHECK_HINT_MAX, CHECK_NARRATE, type CheckModifier, type StoryCheck, type ValidationError,
} from "../schema";
import { isRecord } from "@utils/guards";
import { addError, asString, isOneOf, isPrimitive, refuse, rejectUnknownKeys } from "./common";
import { DISPLAY_LABEL_MAX } from "./display";
import { readGate } from "./gates";

const CHECK_KEYS = ["id", "label", "quality", "roll", "advantage", "modifiers", "narrate", "outcome", "twist", "push_cost", "when", "hint_when"] as const;
const ROLL_KEYS = ["sides", "target", "dice"] as const;
const MODIFIER_KEYS = ["q", "v", "add", "label"] as const;
const HINTED_MODIFIER_KEYS = [...MODIFIER_KEYS, "hint"] as const;
const OUTCOME_KEYS = ["quality", "bands", "partial_margin", "costs", "twist_cue"] as const;
export const GAME_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

const wholeAtLeast = (value: unknown, floor: number): value is number => Number.isInteger(value) && (value as number) >= floor;

export const readLabel = (value: unknown, path: string, errors: ValidationError[]): string | undefined => {
  if (value === undefined) return undefined;
  const label = asString(value)?.trim();
  if (label && label.length <= DISPLAY_LABEL_MAX) return label;
  return refuse(errors, path, `a label is text of at most ${DISPLAY_LABEL_MAX} characters`, undefined);
};

const readHint = (value: unknown, path: string, errors: ValidationError[]): string | undefined => {
  if (value === undefined) return undefined;
  const hint = asString(value)?.trim();
  if (hint && hint.length <= CHECK_HINT_MAX) return hint;
  return refuse(errors, path, `a hint is the player's words for the help, at most ${CHECK_HINT_MAX} characters`, undefined);
};

const readModifier = (entry: unknown, at: string, errors: ValidationError[], hinted: boolean): CheckModifier[] => {
  if (!isRecord(entry)) return refuse(errors, at, "a modifier is {q, v, add}", []);
  rejectUnknownKeys(entry, hinted ? HINTED_MODIFIER_KEYS : MODIFIER_KEYS, at, errors);
  const q = asString(entry.q);
  const add = Number.isInteger(entry.add) && entry.add !== 0 ? entry.add as number : null;
  if (!q) addError(errors, `${at}.q`, "a modifier names the quality it reads");
  if (!isPrimitive(entry.v)) addError(errors, `${at}.v`, "a modifier's value is a literal");
  if (add === null) addError(errors, `${at}.add`, "add is a whole number other than 0");
  const label = readLabel(entry.label, `${at}.label`, errors);
  const hint = hinted ? readHint(entry.hint, `${at}.hint`, errors) : undefined;
  if (!q || !isPrimitive(entry.v) || add === null) return [];
  return [{ q, v: entry.v, add, ...(label ? { label } : {}), ...(hint ? { hint } : {}) }];
};

export const readModifiers = (value: unknown, path: string, errors: ValidationError[], hinted = false): CheckModifier[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return refuse(errors, path, "modifiers are a list of {q, v, add}", []);
  return value.flatMap((entry, index) => readModifier(entry, `${path}.${index}`, errors, hinted));
};

const refuseHiddenHints = (check: Pick<StoryCheck, "modifiers" | "hint_when">, path: string, errors: ValidationError[]) => {
  (check.modifiers ?? []).forEach((modifier, index) => {
    if (modifier.hint) addError(errors, `${path}.modifiers.${index}.hint`, "a hint shows the player what could help, so it is only for a public check (narrate: public)");
  });
  if (check.hint_when) addError(errors, `${path}.hint_when`, "hint_when shows a public check's help list; a hidden check shows none");
};

export const readCheckRoll = (value: unknown, path: string, errors: ValidationError[]): StoryCheck["roll"] | null => {
  if (!isRecord(value)) return refuse(errors, path, "a check rolls {sides, target, dice?}", null);
  rejectUnknownKeys(value, ROLL_KEYS, path, errors);
  const dice = value.dice === undefined ? 1 : value.dice;
  const diceOk = wholeAtLeast(dice, 1) && dice <= CHECK_DICE_MAX;
  if (!wholeAtLeast(value.sides, 2)) addError(errors, `${path}.sides`, "sides is a whole number, at least 2");
  if (!wholeAtLeast(value.target, 1)) addError(errors, `${path}.target`, "target is a whole number, at least 1");
  if (!diceOk) addError(errors, `${path}.dice`, `dice is 1 to ${CHECK_DICE_MAX}`);
  if (!wholeAtLeast(value.sides, 2) || !wholeAtLeast(value.target, 1) || !diceOk) return null;
  return { sides: value.sides, target: value.target, ...(dice > 1 ? { dice } : {}) };
};

export const readCostText = (value: unknown, path: string, errors: ValidationError[], what: string): string | undefined => {
  const text = asString(value)?.trim();
  if (text && text.length <= CHECK_COST_TEXT_MAX) return text;
  return refuse(errors, path, `${what} is text of 1 to ${CHECK_COST_TEXT_MAX} characters`, undefined);
};

const readCosts = (value: unknown, path: string, errors: ValidationError[]): string[] | undefined => {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.length || value.length > CHECK_COSTS_MAX) return refuse(errors, path, `costs is a list of 1 to ${CHECK_COSTS_MAX} lines`, undefined);
  const costs = value.flatMap((entry, index) => readCostText(entry, `${path}.${index}`, errors, "a cost") ?? []);
  return costs.length === value.length ? costs : undefined;
};

const readOutcome = (value: unknown, roll: StoryCheck["roll"] | null, path: string, errors: ValidationError[]): StoryCheck["outcome"] | undefined => {
  if (value === undefined) return undefined;
  if (!isRecord(value)) return refuse(errors, path, "outcome is {quality, bands: margin, partial_margin, costs?, twist_cue?}", undefined);
  rejectUnknownKeys(value, OUTCOME_KEYS, path, errors);
  const quality = asString(value.quality);
  if (!quality) addError(errors, `${path}.quality`, "outcome names the enum it writes");
  if (value.bands !== "margin") addError(errors, `${path}.bands`, "bands must be margin");
  if (!wholeAtLeast(value.partial_margin, 1)) addError(errors, `${path}.partial_margin`, "partial_margin is a whole number, at least 1");
  const costs = readCosts(value.costs, `${path}.costs`, errors);
  const cue = value.twist_cue === undefined ? undefined : readCostText(value.twist_cue, `${path}.twist_cue`, errors, "twist_cue");
  if (cue && roll && (roll.dice ?? 1) < 2) addError(errors, `${path}.twist_cue`, "a twist cue needs at least two dice to match");
  if (!quality || value.bands !== "margin" || !wholeAtLeast(value.partial_margin, 1)) return undefined;
  return { quality, bands: "margin", partial_margin: value.partial_margin, ...(costs ? { costs } : {}), ...(cue ? { twist_cue: cue } : {}) };
};

const readTwist = (value: unknown, roll: StoryCheck["roll"] | null, path: string, errors: ValidationError[]): StoryCheck["twist"] | undefined => {
  if (value === undefined) return undefined;
  const quality = isRecord(value) ? asString(value.quality) : null;
  if (!quality) return refuse(errors, path, "twist is {quality}: the bool a match of the dice writes", undefined);
  if (roll && (roll.dice ?? 1) < 2) addError(errors, path, "a twist needs at least two dice to match");
  return { quality };
};

const readAdvantage = (value: unknown, path: string, errors: ValidationError[]): number | undefined => {
  if (value === undefined) return undefined;
  if (Number.isInteger(value) && value !== 0 && Math.abs(value as number) <= CHECK_DICE_MAX) return value as number;
  return refuse(errors, path, `advantage is a whole number from -${CHECK_DICE_MAX} to ${CHECK_DICE_MAX}, not 0: extra dice, keep the highest (negative: the lowest)`, undefined);
};

export const readCheck = (value: unknown, path: string, errors: ValidationError[]): StoryCheck | null => {
  if (!isRecord(value)) return refuse(errors, path, "a check is an object", null);
  rejectUnknownKeys(value, CHECK_KEYS, path, errors);
  const id = asString(value.id)?.trim() ?? "";
  const quality = asString(value.quality);
  if (!GAME_ID_PATTERN.test(id)) addError(errors, `${path}.id`, "a check id is a lowercase slug");
  if (!quality) addError(errors, `${path}.quality`, "a check names the bool quality it writes");
  if (value.narrate !== undefined && !isOneOf(value.narrate, CHECK_NARRATE)) addError(errors, `${path}.narrate`, "narrate is public or hidden");
  const roll = readCheckRoll(value.roll, `${path}.roll`, errors);
  const advantage = readAdvantage(value.advantage, `${path}.advantage`, errors);
  const twist = readTwist(value.twist, roll, `${path}.twist`, errors);
  const outcome = readOutcome(value.outcome, roll, `${path}.outcome`, errors);
  const modifiers = readModifiers(value.modifiers, `${path}.modifiers`, errors, true);
  const label = readLabel(value.label, `${path}.label`, errors);
  const when = value.when === undefined ? undefined : readGate(value.when, `${path}.when`, errors) ?? undefined;
  const hintWhen = value.hint_when === undefined ? undefined : readGate(value.hint_when, `${path}.hint_when`, errors) ?? undefined;
  const narrate = isOneOf(value.narrate, CHECK_NARRATE) ? value.narrate : "hidden";
  const pushCost = value.push_cost === undefined ? undefined : readCostText(value.push_cost, `${path}.push_cost`, errors, "push_cost");
  if (pushCost && narrate !== "public") addError(errors, `${path}.push_cost`, "only a public check can be pushed, so push_cost is for narrate: public");
  if (narrate !== "public") refuseHiddenHints({ modifiers, hint_when: hintWhen }, path, errors);
  if (!GAME_ID_PATTERN.test(id) || !quality || !roll) return null;
  return {
    id, quality, roll, narrate,
    ...(label ? { label } : {}), ...(advantage ? { advantage } : {}), ...(modifiers.length ? { modifiers } : {}), ...(outcome ? { outcome } : {}), ...(twist ? { twist } : {}),
    ...(pushCost ? { push_cost: pushCost } : {}), ...(when ? { when } : {}),
    ...(hintWhen ? { hint_when: hintWhen } : {}),
  };
};

export const readChecks = (value: unknown, path: string, errors: ValidationError[]): StoryCheck[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return refuse(errors, path, "checks are a list", []);
  return value.map((entry, index) => readCheck(entry, `${path}.${index}`, errors)).filter((check): check is StoryCheck => check !== null);
};
