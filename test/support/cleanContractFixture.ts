import { StoryEngine, type Quality } from "@engine/index";
import { neighbourSet } from "../../src/memory/neighbours";
import type { MemoryEntry } from "../../src/memory/types";
import { deriveScope } from "../../src/extraction/scope";
import { readContract } from "../../src/extraction/sharedRead";
import type { ReadTagOptions, SharedReadContract } from "../../src/extraction/types";
import { READ_LAYOUT_STORY, READ_LAYOUT_TURNS } from "./readLayoutFixture";

const STEP: Quality = {
  key: "rel_mara_player_trust", type: "int", source: "extractor", read_as: "rating", rubric: "from -3 (the opposite) to 3 (completely)",
  criteria: { levels: [-3, -2, -1, 0, 1, 2, 3].map((value) => ({ value, label: `${value}` })) },
  step_rule: { step: 1, min: -3, max: 3, start: 0 },
};

const ROW = {
  id: "m1", tier: "facts", text: "Oren keeps the toll box under the bench.", type: "fact", importance: 2, expiration: "permanent", entities: ["Oren"], confidence: 1,
  activationTriggers: [], evidence: "toll box", createdAt: 1, messageId: 1, recallCount: 0,
} as unknown as MemoryEntry;

export const VARIANTS: ReadonlyArray<[string, Partial<SharedReadContract>]> = [
  ["plain", {}],
  ["flags", { readTags: { keys: true, relations: true, acts: true }, neighbours: [neighbourSet([ROW])?.section ?? ""] }],
  ["recall", { readTags: { keys: true, recall: true } }],
  ["durable", { readTags: { durable: true } }],
  ["permanent", { readTags: { permanent: true, focused: true } }],
  ["hearsay", { hearsay: true }],
  ["step", {}],
  ["deltas-only", { deltasOnly: true, readTags: { keys: true } as ReadTagOptions }],
];

export function offContracts(): Array<{ name: string; contract: SharedReadContract }> {
  const story = READ_LAYOUT_STORY();
  const engine = new StoryEngine();
  engine.loadStory(story);
  const base = engine.serialize();
  return READ_LAYOUT_TURNS.flatMap((turn, index) => (["classic", "stable-first"] as const).flatMap((layout) => VARIANTS.map(([variant, extra]) => {
    const state = { ...base, activeCheckpointId: turn.checkpoint, visitedAnchors: turn.checkpoint === "river" ? ["dock", "river"] : ["dock"],
      blackboard: { ...base.blackboard, values: { ...base.blackboard.values, coins_paid: turn.coins } } };
    const scope = deriveScope(story, turn.checkpoint, state.blackboard, [], undefined);
    const qualities = variant === "step" ? [...scope, { key: STEP.key, quality: STEP, hints: [] }] : scope;
    const contract = {
      ...readContract({ story, state, facts: turn.facts, openArcs: turn.arcs, openPromises: null, epistemicLedgerCapable: true, entities: turn.entities,
        ...(layout === "stable-first" ? { readPrompt: { readLayout: layout } } : {}) }, turn.window, qualities),
      ...extra,
    };
    return { name: `${index}-${layout}-${variant}`, contract };
  })));
}

