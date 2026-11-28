import type { Quality, ValidationError } from "../schema";
import type { WorldInfoRef } from "../worldInfoEffects";
import { LORE_WHILE_KEYS, LORE_WHILE_MAX, LORE_WHILE_REF_KEYS, LORE_WHILE_SWITCH_KEYS, type LoreWhile } from "../loreWhileSchema";
import { isRecord } from "@utils/guards";
import { addError, asString, rejectUnknownKeys } from "./common";
import { readGate, validateGate } from "./gates";

const LIFETIME_KEYS = ["until", "lasting"] as const;

const readStrings = (value: unknown): string[] => (Array.isArray(value) ? value : [value])
  .filter((entry): entry is string => typeof entry === "string").map((entry) => entry.trim()).filter(Boolean);

const readRef = (value: unknown, path: string, errors: ValidationError[]): WorldInfoRef | null => {
  if (!isRecord(value)) {
    addError(errors, path, "a switch is {lorebook, comments}: a book and the exact titles (comments) of its entries");
    return null;
  }
  LIFETIME_KEYS.filter((key) => value[key] !== undefined).forEach((key) =>
    addError(errors, `${path}.${key}`, `${key} has no meaning here: the entry is switched while the gate holds and back when it stops`));
  rejectUnknownKeys(value, [...LORE_WHILE_REF_KEYS, ...LIFETIME_KEYS], path, errors);
  const lorebook = readStrings(value.lorebook)[0] ?? readStrings(value.book)[0] ?? "";
  const comments = readStrings(value.comments ?? value.comment);
  if (!lorebook) addError(errors, `${path}.lorebook`, "lorebook names the book that holds the entries");
  if (!comments.length) addError(errors, `${path}.comments`, "comments lists the exact titles of the entries");
  return lorebook && comments.length ? { lorebook, comments } : null;
};

const readRefs = (value: unknown, path: string, errors: ValidationError[]): WorldInfoRef[] => {
  if (value === undefined) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.flatMap((entry, index) => readRef(entry, Array.isArray(value) ? `${path}.${index}` : path, errors) ?? []);
};

const readRow = (value: unknown, path: string, errors: ValidationError[]): LoreWhile | null => {
  if (!isRecord(value)) {
    addError(errors, path, "a lore_while row is {id, when, world_info}");
    return null;
  }
  rejectUnknownKeys(value, LORE_WHILE_KEYS, path, errors);
  const id = asString(value.id)?.trim() ?? "";
  if (!id) addError(errors, `${path}.id`, "id names this row");
  const when = readGate(value.when, `${path}.when`, errors);
  const switches = isRecord(value.world_info) ? value.world_info : null;
  if (!switches) {
    addError(errors, `${path}.world_info`, "world_info is {enable: [{lorebook, comments}], disable: [...]}");
    return null;
  }
  rejectUnknownKeys(switches, LORE_WHILE_SWITCH_KEYS, `${path}.world_info`, errors);
  const enable = readRefs(switches.enable, `${path}.world_info.enable`, errors);
  const disable = readRefs(switches.disable, `${path}.world_info.disable`, errors);
  if (switches.enable === undefined && switches.disable === undefined) addError(errors, `${path}.world_info`, "world_info switches at least one entry on or off");
  return id && when && (enable.length || disable.length) ? { id, when, world_info: { enable, disable } } : null;
};

export const readLoreWhile = (value: unknown, errors: ValidationError[]): LoreWhile[] | undefined => {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    addError(errors, "lore_while", "lore_while is a list of {id, when, world_info}");
    return undefined;
  }
  if (value.length > LORE_WHILE_MAX) addError(errors, "lore_while", `at most ${String(LORE_WHILE_MAX)} rows`);
  const rows: LoreWhile[] = [];
  value.slice(0, LORE_WHILE_MAX).forEach((entry, index) => {
    const row = readRow(entry, `lore_while.${index}`, errors);
    if (!row) return;
    if (rows.some((held) => held.id === row.id)) addError(errors, `lore_while.${index}.id`, `a second row with id '${row.id}'`);
    else rows.push(row);
  });
  return rows.length ? rows : undefined;
};

export const checkLoreWhile = (rows: LoreWhile[] | undefined, qualityByKey: Record<string, Quality>, errors: ValidationError[]): LoreWhile[] | undefined => {
  rows?.forEach((row, index) => validateGate(row.when, qualityByKey, `lore_while.${index}.when`, errors));
  return rows;
};
