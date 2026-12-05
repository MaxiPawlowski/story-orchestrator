import type { MemoryEntry } from "@memory/index";
import type { MemoryCoordinatorDeps } from "./coordinators/memoryCoordinator";

export const summaryPrivacy = async (deps: MemoryCoordinatorDeps, entry: MemoryEntry, window: { from: number; to: number }): Promise<MemoryEntry> =>
  (deps.getMemory().settings.summaryPrivacyRead === true && entry.text ? (await import("./summaryPrivacyGate")).gateEntry(deps, entry, window) : entry);
