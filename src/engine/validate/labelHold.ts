import { isRecord } from "@utils/guards";
import type { PublicLabel, ValidationError } from "../schema";
import { refuse, rejectUnknownKeys } from "./common";

export const LABEL_HOLD_MAX = 5;
const HOLD_KEYS = ["up", "down"] as const;

const isInt = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);

const holdTurns = (value: unknown): value is number => isInt(value) && value >= 1 && value <= LABEL_HOLD_MAX;

export const readLabelHold = (value: unknown, path: string, errors: ValidationError[]): PublicLabel["hold"] => {
  if (holdTurns(value)) return value;
  const shape = `hold is a whole number from 1 to ${LABEL_HOLD_MAX}, or {up?, down?} with such numbers`;
  if (!isRecord(value)) return refuse(errors, path, shape, undefined);
  rejectUnknownKeys(value, HOLD_KEYS, path, errors);
  const up = value.up === undefined || holdTurns(value.up) ? value.up : refuse(errors, `${path}.up`, shape, undefined);
  const down = value.down === undefined || holdTurns(value.down) ? value.down : refuse(errors, `${path}.down`, shape, undefined);
  if (up === undefined && down === undefined) return refuse(errors, path, shape, undefined);
  return { ...(up !== undefined ? { up } : {}), ...(down !== undefined ? { down } : {}) };
};
