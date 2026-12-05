import { StoryEngine, type EngineState } from "./engine";
import { diffStories, pruneEngineHistory, pruneEngineState } from "./storyDiff";
import { parseStoryOrThrow } from "./validate";
import type { Story } from "./schema";

const played = (): Story => ({
  id: "harbour-fog",
  title: "Harbour Fog",
  description: "Three authored places and one generated beat between the last two.",
  qualities: [{ key: "step", type: "int", source: "extractor", rubric: "How far along the walk is the party?" }],
  roster: [],
  checkpoints: [
    { id: "quay", name: "Quay", objective: "Begin.", type: "anchor", start: true },
    { id: "bridge", name: "Bridge", objective: "Cross.", type: "anchor" },
    { id: "gen_fog_1", name: "Fog bank", objective: "Grope on.", type: "intermediate" },
    { id: "tower", name: "Tower", objective: "Climb.", type: "anchor" },
  ],
  transitions: [
    { from: "quay", to: "bridge", priority: 0, gate: { q: "step", op: ">=", v: 1 } },
    { from: "bridge", to: "gen_fog_1", priority: 0, gate: { q: "step", op: ">=", v: 2 } },
    { from: "gen_fog_1", to: "tower", priority: 0, gate: { q: "step", op: ">=", v: 3 } },
  ],
});

const kept = (): Story => {
  const story = played();
  return {
    ...story,
    checkpoints: story.checkpoints.filter((checkpoint) => checkpoint.id !== "gen_fog_1"),
    transitions: [story.transitions[0], { from: "bridge", to: "tower", priority: 0, gate: { q: "step", op: ">=", v: 3 } }],
  };
};

const walk = (): StoryEngine => {
  const engine = new StoryEngine();
  engine.loadStory(parseStoryOrThrow(played()));
  [1, 2, null, 3, null].forEach((step, index) => {
    if (step !== null) engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: [{ q: "step", v: step, source: "extractor" }] });
    engine.commitBoundary({ lastMessageId: index * 2 + 2, chatLength: index * 2 + 3 });
  });
  return engine;
};

const updated = () => {
  const engine = walk();
  const state = engine.serialize();
  const next = parseStoryOrThrow(kept());
  const diff = diffStories(parseStoryOrThrow(played()), next, state);
  const swapped = new StoryEngine();
  swapped.loadStory(next);
  swapped.hydrate(pruneEngineState(state, next, diff), pruneEngineHistory(engine.serializeHistory(), next, diff));
  return { engine, state, next, diff, swapped };
};

const trail = (state: EngineState) => ({
  activeCheckpointId: state.activeCheckpointId,
  visitedPath: state.visitedPath,
  visitedAnchors: state.visitedAnchors,
  stagedFrom: state.stagedFrom,
  checkpointStartedBoundary: state.checkpointStartedBoundary,
  checkpointStartedMessageId: state.checkpointStartedMessageId,
});

describe("81.6 rollback after a kept story update that dropped a generated beat", () => {
  it("walks the fixture as expected and the update is a kept one", () => {
    const { engine, state, diff } = updated();
    expect(engine.stateLog.map((entry) => entry.after.activeCheckpointId)).toEqual(["bridge", "gen_fog_1", "gen_fog_1", "tower", "tower"]);
    expect(state.activeCheckpointId).toBe("tower");
    expect(diff.classification).toBe("compatible");
    expect(diff.reanchorTo).toBeNull();
  });

  it("a pruned snapshot that sat on the dropped beat names the last checkpoint of its own trail, not the start", () => {
    const { engine, next, diff } = updated();
    const pruned = pruneEngineHistory(engine.serializeHistory(), next, diff);
    expect(pruned?.log.map((entry) => entry.after.activeCheckpointId)).toEqual(["bridge", "bridge", "bridge", "tower", "tower"]);
    expect(pruned?.log.map((entry) => entry.before.activeCheckpointId)).toEqual(["quay", "bridge", "bridge", "bridge", "tower"]);
    expect(pruned?.log[2].after.visitedPath).toEqual(["quay", "bridge"]);
  });

  it("rolling back to a boundary on the dropped beat parks the chat at the bridge", () => {
    const { swapped } = updated();
    expect(swapped.rollbackTo(3)).toEqual({ ok: true, result: "applied" });
    expect(swapped.activeCheckpoint?.id).toBe("bridge");
    expect(swapped.serialize().visitedPath).toEqual(["quay", "bridge"]);
    expect(swapped.ensureActiveCheckpoint()).toBeNull();
  });

  it("rollback equals reloading the unpruned snapshot into the kept graph", () => {
    const { engine, next, swapped } = updated();
    const original = engine.stateLog[2].after;
    swapped.rollbackTo(3);
    const reloaded = new StoryEngine();
    reloaded.loadStory(next);
    reloaded.hydrate(original);
    expect(trail(swapped.serialize())).toEqual(trail(reloaded.serialize()));
    expect(swapped.serialize().blackboard.values).toEqual(reloaded.serialize().blackboard.values);
  });

  it("replaying the same turns after the rollback reaches the tower again", () => {
    const { swapped } = updated();
    swapped.rollbackTo(3);
    swapped.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: [{ q: "step", v: 3, source: "extractor" }] });
    expect(swapped.commitBoundary({ lastMessageId: 8, chatLength: 9 }).fired?.to).toBe("tower");
  });

  it("an update that removes the active checkpoint still re-anchors at the start with fresh counters", () => {
    const engine = walk();
    engine.rollbackTo(3);
    const state = engine.serialize();
    const next = parseStoryOrThrow(kept());
    const diff = diffStories(parseStoryOrThrow(played()), next, state);
    expect(diff.reanchorTo).toBe("quay");
    expect(pruneEngineHistory(engine.serializeHistory(), next, diff)).toBeNull();
    const pruned = pruneEngineState(state, next, diff);
    expect(pruned.activeCheckpointId).toBe("quay");
    expect(pruned.checkpointStartedBoundary).toBe(state.boundary);
  });
});
