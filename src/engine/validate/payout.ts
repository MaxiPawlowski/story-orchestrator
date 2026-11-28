import type { GateNode, QuestReward, ValidationError } from "../schema";
import { isRecord } from "@utils/guards";
import { addError, isPrimitive, refuse, rejectUnknownKeys } from "./common";
import { readGate } from "./gates";
import { readLabel } from "./checks";
import { readCheckpointEffects } from "./checkpoints";

export const REWARD_KEYS = ["set", "effects", "label", "visible_when"] as const;
export const REWARD_EFFECT_KEYS = ["world_info", "cast_changes", "npc_replies"] as const;

const optionalGate = (value: unknown, path: string, errors: ValidationError[]): GateNode | undefined =>
  (value === undefined ? undefined : readGate(value, path, errors) ?? undefined);

export const readRewardSet = (value: unknown, path: string, errors: ValidationError[]): QuestReward["set"] => {
  if (value === undefined) return undefined;
  if (!isRecord(value)) return refuse(errors, path, "set is {qualityKey: value or {add}}", undefined);
  const set: NonNullable<QuestReward["set"]> = {};
  Object.entries(value).forEach(([key, write]) => {
    if (isPrimitive(write)) set[key] = write;
    else if (isRecord(write) && typeof write.add === "number" && Number.isFinite(write.add)) set[key] = { add: write.add };
    else addError(errors, `${path}.${key}`, "a reward writes a literal or {add: number}");
  });
  return Object.keys(set).length ? set : undefined;
};

export const readPayout = (value: Record<string, unknown>, path: string, errors: ValidationError[]): QuestReward => {
  if (value.effects !== undefined && isRecord(value.effects)) rejectUnknownKeys(value.effects, REWARD_EFFECT_KEYS, `${path}.effects`, errors);
  else if (value.effects !== undefined) addError(errors, `${path}.effects`, "effects is {world_info?, cast_changes?, npc_replies?}");
  const effects = isRecord(value.effects) ? readCheckpointEffects(value.effects, `${path}.effects`, errors) : null;
  (effects?.npc_replies ?? []).forEach((reply, index) => {
    if (reply.trigger !== "onEnter") addError(errors, `${path}.effects.npc_replies.${index}.trigger`, "a reward's reply fires once, when the reward lands: trigger onEnter");
  });
  const set = readRewardSet(value.set, `${path}.set`, errors);
  const label = readLabel(value.label, `${path}.label`, errors);
  const visible = optionalGate(value.visible_when, `${path}.visible_when`, errors);
  const kept = effects ? Object.fromEntries(Object.entries(effects).filter(([key]) => (REWARD_EFFECT_KEYS as readonly string[]).includes(key))) : {};
  return { ...(set ? { set } : {}), ...(Object.keys(kept).length ? { effects: kept } : {}), ...(label ? { label } : {}), ...(visible ? { visible_when: visible } : {}) };
};

