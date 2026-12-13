import { discoveryRef } from "../pressureSchema";
import type { StoryCodex } from "../codexSchema";
import type { Checkpoint, ValidationError } from "../schema";
import { addError } from "./common";

export const CHECKPOINT_DISCOVERIES_MAX = 6;

export const readDiscoveries = (value: Record<string, unknown>, path: string, errors: ValidationError[]): Pick<Checkpoint, "discoveries"> => {
  const raw = value.discoveries;
  if (raw === undefined) return {};
  const at = `${path}.discoveries`;
  if (!Array.isArray(raw) || !raw.length || raw.length > CHECKPOINT_DISCOVERIES_MAX) {
    addError(errors, at, `discoveries is an ordered list of 1 to ${CHECKPOINT_DISCOVERIES_MAX} codex facts`);
    return {};
  }
  const refs = raw.map((entry) => (typeof entry === "string" ? entry.trim() : ""));
  const bad = refs.findIndex((ref) => !discoveryRef(ref));
  if (bad >= 0) {
    addError(errors, `${at}.${bad}`, "a discovery names a codex fact: people:<entry>.<fact> or places:<entry>.<fact>");
    return {};
  }
  if (new Set(refs).size !== refs.length) {
    addError(errors, at, "a discovery is listed twice");
    return {};
  }
  return { discoveries: refs };
};

export const discoveryFact = (codex: StoryCodex | undefined, ref: string) => {
  const parsed = discoveryRef(ref);
  const entry = parsed ? codex?.[parsed.page]?.find((candidate) => candidate.id === parsed.entry) : undefined;
  const fact = parsed ? entry?.facts.find((candidate) => candidate.id === parsed.fact) : undefined;
  return parsed && entry && fact ? { ...parsed, entry, fact } : null;
};

export const checkDiscoveries = (codex: StoryCodex | undefined, checkpoints: readonly Checkpoint[], errors: ValidationError[]) => {
  checkpoints.forEach((checkpoint, index) => (checkpoint.discoveries ?? []).forEach((ref, at) => {
    if (!discoveryFact(codex, ref)) addError(errors, `checkpoints.${index}.discoveries.${at}`, `'${ref}' is not a fact in the codex`);
  }));
};
