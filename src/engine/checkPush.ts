import { valueReader } from "./quests";
import { checkPushedKey, checkRolledKey, type NormalizedStory, type PrimitiveValue, type StoryCheck } from "./schema";
import { checkAttempted, checksAt, checksById, type ActiveCheck } from "./storyChecks";

type Values = Readonly<Record<string, PrimitiveValue>>;

export interface PushView {
  boundary: number;
  activeCheckpointId: string;
  checkpointStartedBoundary: number;
  values: Values;
}

export const pushedAt = (check: StoryCheck, values: Values): number | null => {
  const at = values[checkPushedKey(check.id)];
  return typeof at === "number" ? at : null;
};

export const pushedThisVisit = (check: StoryCheck, values: Values, visit: number): boolean => {
  const at = pushedAt(check, values);
  return at !== null && at > visit;
};

export const checkPushedKeys = (story: Pick<NormalizedStory, "checkpoints" | "transitions">): string[] =>
  [...checksById(story).values()].filter((check) => check.narrate === "public").map((check) => checkPushedKey(check.id));

const rolledThisVisit = (check: StoryCheck, values: Values, visit: number): boolean => {
  const at = values[checkRolledKey(check.id)];
  return typeof at === "number" && at > visit;
};

export const checkPushable = (active: ActiveCheck, view: PushView): boolean => {
  const { check } = active;
  const visit = view.checkpointStartedBoundary;
  if (check.narrate !== "public" || view.boundary <= visit || view.values[check.quality] !== false || pushedThisVisit(check, view.values, visit)) return false;
  return check.when ? rolledThisVisit(check, view.values, visit) : checkAttempted(active, valueReader(view.values));
};

export const pushableChecks = (story: Pick<NormalizedStory, "checkpointById" | "outgoingByCheckpoint">, view: PushView): StoryCheck[] =>
  checksAt(story, view.activeCheckpointId).filter((active) => checkPushable(active, view)).map(({ check }) => check);
