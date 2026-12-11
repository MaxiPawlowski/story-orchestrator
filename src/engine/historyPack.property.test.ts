import { StoryEngine, type EngineHistory, type EngineState } from "./engine";
import { packHistory, sameValue, unpackHistory } from "./historyPack";
import type { NormalizedStory, PrimitiveValue } from "./schema";
import { labStory, randomWrites, rng, type Rng } from "../../test/support/codexLab";

type Turn = Array<{ q: string; v: PrimitiveValue }>;

const script = (random: Rng, story: NormalizedStory, length: number): Turn[] => Array.from({ length }, () => randomWrites(random, story));

const engineFor = (story: NormalizedStory) => {
  const engine = new StoryEngine({ now: () => 0 });
  engine.loadStory(story);
  return engine;
};

const play = (engine: StoryEngine, turns: Turn[], from: number) => {
  turns.forEach((deltas, index) => {
    const message = (from + index + 1) * 2;
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, turnRange: { from: message - 1, to: message }, deltas: deltas.map((delta) => ({ ...delta, source: "extractor" as const })) });
    engine.commitBoundary({ lastMessageId: message, chatLength: message + 1 });
  });
};

const stored = (history: EngineHistory): EngineHistory => unpackHistory(JSON.parse(JSON.stringify(packHistory(history))));

const reloaded = (story: NormalizedStory, from: StoryEngine): StoryEngine => {
  const engine = engineFor(story);
  engine.hydrate(JSON.parse(JSON.stringify(from.serialize())) as EngineState, JSON.parse(JSON.stringify(stored(from.serializeHistory()))) as EngineHistory);
  return engine;
};

const view = (engine: StoryEngine) => {
  const state = engine.serialize();
  return { values: state.blackboard.values, active: state.activeCheckpointId, path: state.visitedPath, boundary: state.boundary };
};

describe("plan 86 G1: the stored boundary log keeps each entry's after and only a before that differs from the previous after", () => {
  const SEEDS = Array.from({ length: 40 }, (_, at) => at + 1);

  test.each(SEEDS)("seed %i: pack, JSON and unpack give back the history exactly, and a reloaded run rolls back like the live one", (seed) => {
    const random = rng(seed * 104729);
    const story = labStory();
    const turns = script(random, story, 4 + (seed % 17));
    const live = engineFor(story);
    play(live, turns, 0);
    const history = live.serializeHistory();
    expect(sameValue(stored(history), JSON.parse(JSON.stringify(history)))).toBe(true);
    expect(packHistory(history).log.every((entry) => entry.before === undefined)).toBe(true);
    const restored = reloaded(story, live);
    const message = 2 * (1 + Math.floor(random.next() * turns.length));
    expect(restored.shouldRollbackFromMessage(message)).toBe(live.shouldRollbackFromMessage(message));
    const boundary = live.boundaryBeforeMessage(message);
    expect(restored.boundaryBeforeMessage(message)).toBe(boundary);
    if (boundary === null) return;
    expect(live.rollbackTo(boundary)).toEqual(restored.rollbackTo(boundary));
    expect(view(restored)).toEqual(view(live));
    const at = live.serialize().boundary;
    play(live, turns.slice(at), at);
    play(restored, turns.slice(at), at);
    expect(view(restored)).toEqual(view(live));
  });

  it("control: an entry whose before is not the previous after keeps its before, so the round trip stays exact", () => {
    const story = labStory();
    const live = engineFor(story);
    play(live, script(rng(7), story, 5), 0);
    const history = live.serializeHistory();
    const odd = { ...history.log[2].before, lastMessageId: 999 };
    const edited: EngineHistory = { ...history, log: history.log.map((entry, index) => (index === 2 ? { ...entry, before: odd } : entry)) };
    const packed = packHistory(edited);
    expect(packed.log.map((entry) => entry.before !== undefined)).toEqual(edited.log.map((_, index) => index === 2));
    expect(sameValue(stored(edited), JSON.parse(JSON.stringify(edited)))).toBe(true);
  });

  it("is a fraction of the full log once states are large", () => {
    const story = labStory();
    const live = engineFor(story);
    play(live, script(rng(11), story, 60), 0);
    const history = live.serializeHistory();
    const full = JSON.stringify(history).length;
    const packed = JSON.stringify(packHistory(history)).length;
    process.stdout.write(`[G1] boundary log ${full} -> ${packed} chars\n`);
    expect(packed).toBeLessThan(full * 0.7);
  });
});
