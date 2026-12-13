import { nearExits, type EngineState, type NearExit, type NormalizedStory } from "@engine/index";
import { LOOKAHEAD_PREGEN_P } from "@judge/policy";
import { isSceneStale, type SceneReadRecord } from "@judge/scene";

export interface LookaheadSources {
  story: NormalizedStory | null;
  state: Pick<EngineState, "activeCheckpointId" | "blackboard"> | null;
  pendingTo?: string | null;
  scene?: SceneReadRecord | null;
}

export const lookaheadOf = (sources: LookaheadSources): NearExit[] => {
  const { story, state } = sources;
  if (!story || !state) return [];
  const scene = sources.scene && !isSceneStale(sources.scene) ? sources.scene : null;
  return nearExits(story, state.blackboard.values, {
    active: state.activeCheckpointId, pendingTo: sources.pendingTo ?? null, heading: scene?.headingTo ?? null, minHeadingP: LOOKAHEAD_PREGEN_P,
  });
};

export interface LookaheadView {
  exits: Array<{ to: string; toName: string; reasons: string[]; urgent: boolean; unmet: string[]; party: boolean }>;
}

export const lookaheadView = (exits: readonly NearExit[]): LookaheadView | null => (exits.length ? {
  exits: exits.map((exit) => ({
    to: exit.to, toName: exit.toName || exit.to, reasons: [...exit.reasons], urgent: exit.urgent, unmet: exit.unmet.map((leaf) => leaf.q), party: exit.party.length > 0,
  })),
} : null);
