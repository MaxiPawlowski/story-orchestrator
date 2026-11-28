import { checkAttempted, checkRolledKey, checksAt, valueReader, type ActiveCheck, type EngineState, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { checkLabel } from "./storyCheckDraws";

let read: () => boolean = () => true;

export const setPendingSwitch = (next: () => boolean): void => { read = next; };

export const checkPendingOn = (): boolean => read();

type Values = Readonly<Record<string, PrimitiveValue>>;

export const awaitingAttempt = (story: NormalizedStory, state: EngineState): ActiveCheck[] => {
  const values = state.blackboard.values as Values;
  const reader = valueReader(values);
  return checksAt(story, state.activeCheckpointId).filter((active) => {
    if (active.check.narrate !== "public") return false;
    if (active.transition) return !checkAttempted(active, reader);
    const rolled = values[checkRolledKey(active.check.id)];
    return Boolean(active.check.when) && !(typeof rolled === "number" && rolled > state.checkpointStartedBoundary);
  });
};

export const CHECK_PENDING_HEADER = "These attempts wait on the story's own roll. If this reply reaches one of them, show the attempt begin and stop "
  + "before it is clear whether it works: never say it succeeds or fails, and never mention dice. A later reply is told how it fell.";

export function checkPendingBlock(story: NormalizedStory | null, state: EngineState | null, on: boolean): string | null {
  if (!story || !state || !on) return null;
  const labels = [...new Set(awaitingAttempt(story, state).map(({ check }) => checkLabel(story, check)))];
  return labels.length ? [CHECK_PENDING_HEADER, ...labels.map((label) => `- ${label}`)].join("\n") : null;
}
