import { playerRows, type MemoryEntry } from "@memory/index";
import type { MemoryRuntimeState } from "./types";

export const memoryShownOf = (memory: Pick<MemoryRuntimeState, "entries" | "settings">, shared?: (rows: MemoryEntry[]) => MemoryEntry[], resting?: (text: string) => string): MemoryEntry[] =>
  (memory.settings?.enabled === false ? [] : playerRows(memory.entries, shared, resting));
