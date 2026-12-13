import type { Checkpoint, PrimitiveValue, Story } from "@engine/schema";
import { mergeEffect, readState } from "@backdrop/select";
import { pickPreparedBackground } from "./variant";

export interface ScenePickInput {
  story: Pick<Story, "backdrop_defaults">;
  checkpoint: Pick<Checkpoint, "effects">;
  values: Readonly<Record<string, PrimitiveValue>>;
}

export const preparedSceneName = (input: ScenePickInput, name: string, available: ReadonlySet<string>): string => {
  if (!available.size) return name;
  const state = readState(name, input.values, mergeEffect(input.story.backdrop_defaults, input.checkpoint.effects?.backdrop));
  return pickPreparedBackground(name, state, available);
};
