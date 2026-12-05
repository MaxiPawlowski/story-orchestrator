import { gateKeys, PARTY_LOCATION_KEY, type BlackboardSnapshot, type NormalizedStory } from "@engine/index";
import { deriveScope } from "./scope";
import type { ExtraGateSource, ScopedQuality } from "./types";

export const exitGateKeys = (story: NormalizedStory, activeCheckpointId: string, extraGateSources: readonly ExtraGateSource[] = []): Set<string> => new Set([
  ...(story.outgoingByCheckpoint[activeCheckpointId] ?? []).flatMap((transition) => gateKeys(transition.gate)),
  ...extraGateSources.filter((source) => source.checkpointId === activeCheckpointId).flatMap((source) => gateKeys(source.gate)),
  PARTY_LOCATION_KEY,
]);

export const bridgeScope = (
  story: NormalizedStory,
  state: { activeCheckpointId: string; blackboard: BlackboardSnapshot },
  extraGateSources: ExtraGateSource[] = [],
): ScopedQuality[] => {
  const held = exitGateKeys(story, state.activeCheckpointId, extraGateSources);
  return deriveScope(story, state.activeCheckpointId, state.blackboard, extraGateSources).filter((entry) => !held.has(entry.key));
};
