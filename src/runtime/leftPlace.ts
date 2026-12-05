import { isEstablished, type MemoryEntry } from "@memory/index";
import type { PlaceTrack } from "./scenePlace";

export const movedAt = (track: PlaceTrack | undefined): number | null => [...(track?.rows ?? [])].reverse().find((row) => row.by !== "first")?.at ?? null;

export const placeExpired = (entries: readonly MemoryEntry[], track: PlaceTrack | undefined): Set<string> => leftPlaceIds(entries, movedAt(track));

export function leftPlaceIds(entries: readonly MemoryEntry[], moved: number | null): Set<string> {
  if (moved === null) return new Set();
  return new Set(entries.filter((entry) => entry.tier === "session_details" && entry.type === "scene" && entry.expiration !== "permanent" && !entry.pinned
    && !isEstablished(entry) && typeof entry.messageId === "number" && entry.messageId < moved).map((entry) => entry.id));
}
