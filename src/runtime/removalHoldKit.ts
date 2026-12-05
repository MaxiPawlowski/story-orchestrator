import type { NormalizedStory, StoryEngine } from "@engine/index";
import { keptRemovals, type HeldFlip, type RemovalReading } from "@memory/removalHold";
import { getGlobalSettings } from "./settingsStore";

export const removalsKept = <T extends RemovalReading>(story: NormalizedStory | null, engine: StoryEngine, readings: T[], held: (summary: string, rows: HeldFlip[]) => void): T[] | null =>
  keptRemovals(getGlobalSettings().memory.removalHold === true, story, engine.serialize().blackboard.values, readings, held);
