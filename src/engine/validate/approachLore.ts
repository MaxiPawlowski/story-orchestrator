import type { Checkpoint, ValidationError } from "../schema";
import { checkpointWorldInfo, readWorldInfoEffect, type WorldInfoRef } from "../worldInfoEffects";
import { addError } from "./common";

const bookOf = (name: string) => name.trim().toLowerCase();

export const readApproachLore = (value: Record<string, unknown>, path: string, errors: ValidationError[]): Pick<Checkpoint, "approach_lore"> => {
  const raw = value.approach_lore;
  if (raw === undefined) return {};
  const at = `${path}.approach_lore`;
  if (!Array.isArray(raw)) {
    addError(errors, at, "approach_lore must be a list of { lorebook, comments } refs");
    return {};
  }
  const refs = readWorldInfoEffect({ enable: raw }).enable;
  if (refs.length !== raw.length) {
    addError(errors, at, "each approach_lore ref needs a lorebook and at least one entry comment");
    return {};
  }
  const own = checkpointWorldInfo(value).enable;
  const enabled = (ref: WorldInfoRef, comment: string) => own.some((entry) => bookOf(entry.lorebook) === bookOf(ref.lorebook) && entry.comments.includes(comment));
  const outside = refs.flatMap((ref) => ref.comments.filter((comment) => !enabled(ref, comment)).map((comment) => `"${comment}" (${ref.lorebook})`));
  if (outside.length) {
    addError(errors, at, `approach_lore may only list entries this beat's effects.world_info enables; not enabled here: ${outside.join(", ")}`);
    return {};
  }
  return refs.length ? { approach_lore: refs.map((ref) => ({ lorebook: ref.lorebook, comments: ref.comments })) } : {};
};
