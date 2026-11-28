import type { GateNode } from "./schema";

export interface LoreBinding {
  book: string;
  entry: string;
}

export interface TimedLoreBinding extends LoreBinding {
  when?: GateNode;
}

export type LoreBindings = Record<string, LoreBinding>;

export type PlaceLoreBinding = LoreBinding | TimedLoreBinding[];

export type PlaceLore = Record<string, PlaceLoreBinding>;

export const LORE_BINDING_KEYS = ["book", "entry"] as const;
export const TIMED_LORE_BINDING_KEYS = ["book", "entry", "when"] as const;
export const LORE_BINDINGS_MAX = 60;
export const PLACE_LORE_LIST_MAX = 8;
export const PLACE_LORE_PINNED_MAX = 3;

export const placeLoreList = (binding: PlaceLoreBinding | undefined): TimedLoreBinding[] =>
  (binding === undefined ? [] : Array.isArray(binding) ? binding : [binding]);
