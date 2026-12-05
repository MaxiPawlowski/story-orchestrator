import type { SceneBreakSignal } from "@memory/index";
import type { PlaceRow } from "./scenePlace";

export const placeSceneBreak = (steady: { changed?: PlaceRow | null; since?: number }, sceneStart: number): SceneBreakSignal | null =>
  steady.changed?.by === "agree" && steady.since !== undefined && steady.since > sceneStart ? { at: steady.since, reason: "location" } : null;

export const placeBreakOf = (memory: { placeBreaks: boolean; sceneStart: (to: number) => number }, steady: { changed?: PlaceRow | null; since?: number },
  newest: number): SceneBreakSignal | undefined => (memory.placeBreaks ? placeSceneBreak(steady, memory.sceneStart(newest)) ?? undefined : undefined);
