import type { GateNode } from "./schema";
import type { WorldInfoRef } from "./worldInfoEffects";

export interface LoreWhileSwitches {
  enable: WorldInfoRef[];
  disable: WorldInfoRef[];
}

export interface LoreWhile {
  id: string;
  when: GateNode;
  world_info: LoreWhileSwitches;
}

export const LORE_WHILE_KEYS = ["id", "when", "world_info"] as const;
export const LORE_WHILE_SWITCH_KEYS = ["enable", "disable"] as const;
export const LORE_WHILE_REF_KEYS = ["lorebook", "book", "comments", "comment"] as const;
export const LORE_WHILE_MAX = 40;
