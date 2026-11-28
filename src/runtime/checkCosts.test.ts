import { StoryEngine, parseStory, parseStoryOrThrow, pickCost, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { createChanceSeams } from "./chance";
import { checkOutcomeBlock, checkRecordsAt, createChecks, recordChecks, rollbackChecks, sanitizeChecks, type ChecksRuntimeState } from "./storyCheckDraws";

const COSTS = ["a scraped hand", "a dropped lantern", "the noise carries"];

const raw = (outcome: Record<string, unknown> = {}, roll: Record<string, unknown> = { sides: 4, target: 1 }) => ({
  id: "climb", title: "Climb", description: "Synthetic.", roster: [],
  qualities: [
    { key: "at_wall", type: "bool", source: "extractor", rubric: "Is the party at the wall?" },
    { key: "climbed", type: "bool", source: "code", rubric: "Did the climb succeed?" },
    { key: "climb_degree", type: "enum", values: ["miss", "weak", "strong"], source: "code", rubric: "How well." },
  ],
  checkpoints: [{ id: "base", name: "Base", type: "anchor", start: true, objective: "Climb." }, { id: "top", name: "Top", type: "anchor", objective: "Rest." }],
  transitions: [{
    from: "base", to: "top", priority: 0,
    gate: { all: [{ q: "at_wall", op: "==", v: true }, { q: "climbed", op: "==", v: true }, { q: "climb_degree", op: "==", v: "miss" }] },
    check: {
      id: "climb", label: "Climb", quality: "climbed", roll, narrate: "public",
      outcome: { quality: "climb_degree", bands: "margin", partial_margin: 100, costs: COSTS, ...outcome },
    },
  }],
});

const playing = (story: NormalizedStory, chatId: string) => {
  const ids = { chatId, storyId: "climb" };
  const seams = createChanceSeams(() => ({ ...ids, boundary: 0, qualities: story.qualities, story }), () => undefined);
  const engine = new StoryEngine({ now: () => 0, derive: seams.derive });
  engine.loadStory(story);
  let message = 0;
  let checks: ChecksRuntimeState = createChecks();
  const turn = (deltas: Record<string, PrimitiveValue> = {}) => {
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: Object.entries(deltas).map(([q, v]) => ({ q, v, source: "extractor" as const })) });
    message += 2;
    engine.commitBoundary({ lastMessageId: message, chatLength: message + 1 });
    checks = recordChecks(checks, checkRecordsAt(story, ids, engine.stateLog.at(-1)!));
    return message;
  };
  return { turn, checks: () => checks, setChecks: (next: ChecksRuntimeState) => { checks = next; } };
};

const errorsOf = (story: unknown): string[] => {
  const parsed = parseStory(story);
  return Array.isArray(parsed) ? parsed.map((error) => `${error.path}: ${error.message}`) : [];
};

describe("v3.0 60 C1: authored weak-success cost and twist cue", () => {
  test("pickCost spreads the unit over the list and clamps the ends", () => {
    expect(pickCost(COSTS, 0)).toBe(COSTS[0]);
    expect(pickCost(COSTS, 0.5)).toBe(COSTS[1]);
    expect(pickCost(COSTS, 0.9999)).toBe(COSTS[2]);
    expect(pickCost(COSTS, 1)).toBe(COSTS[2]);
    expect(pickCost(undefined, 0.5)).toBeUndefined();
    expect(pickCost([], 0.5)).toBeUndefined();
  });

  test("a weak success names one authored cost, drawn from the visit's seed, and a replay draws the same one", () => {
    const story = parseStoryOrThrow(raw());
    const picks = new Set<string>();
    for (const chat of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      const first = playing(story, chat);
      const message = first.turn({ at_wall: true });
      const [record] = first.checks().records;
      expect(record.outcome).toBe("weak");
      expect(COSTS).toContain(record.cost);
      picks.add(record.cost!);
      expect(checkOutcomeBlock(story, first.checks().records, message)).toContain(`- Climb: only just succeeds; cost: ${record.cost}.`);
      first.setChecks(rollbackChecks(first.checks(), message));
      const again = playing(story, chat);
      again.turn({ at_wall: true });
      expect(again.checks().records).toEqual([record]);
      expect(sanitizeChecks(JSON.parse(JSON.stringify(again.checks())))).toEqual(again.checks());
    }
    expect(picks.size).toBeGreaterThan(1);
  });

  test("with no authored cost the 56 A1 line stays, and a strong or missed roll names no cost", () => {
    const bare = parseStoryOrThrow(raw({ costs: undefined }));
    const play = playing(bare, "a");
    const message = play.turn({ at_wall: true });
    expect(play.checks().records[0].cost).toBeUndefined();
    expect(checkOutcomeBlock(bare, play.checks().records, message)).toMatch(/^- Climb: only just succeeds\.$/m);
    const strong = parseStoryOrThrow(raw({ partial_margin: 1 }, { sides: 4, target: 1, dice: 2 }));
    const strongPlay = playing(strong, "a");
    strongPlay.turn({ at_wall: true });
    expect(strongPlay.checks().records[0]).toMatchObject({ outcome: "strong" });
    expect(strongPlay.checks().records[0].cost).toBeUndefined();
    const missing = parseStoryOrThrow(raw({}, { sides: 4, target: 99 }));
    const missPlay = playing(missing, "a");
    missPlay.turn({ at_wall: true });
    expect(missPlay.checks().records[0]).toMatchObject({ outcome: "miss" });
    expect(missPlay.checks().records[0].cost).toBeUndefined();
  });

  test("a twist names its authored cue", () => {
    const story = parseStoryOrThrow(raw({ twist_cue: "a guard looks up" }, { sides: 4, target: 1, dice: 2 }));
    const block = checkOutcomeBlock(story, [{ checkId: "climb", boundary: 1, messageId: 3, visit: 0, draws: [2, 2], modifiers: [], total: 4, target: 1, outcome: "weak", twist: true, cost: "a scraped hand" }], 3);
    expect(block).toMatch(/^- Climb: only just succeeds; cost: a scraped hand, with a twist: a guard looks up\.$/m);
    const plain = checkOutcomeBlock(parseStoryOrThrow(raw({ costs: undefined }, { sides: 4, target: 1, dice: 2 })), [{ checkId: "climb", boundary: 1, messageId: 3, visit: 0, draws: [2, 2], modifiers: [], total: 4, target: 1, outcome: "strong", twist: true }], 3);
    expect(plain).toMatch(/^- Climb: succeeds cleanly, with a twist\.$/m);
  });

  test("validation refuses an empty or overlong cost, too many costs, an unknown key and a twist cue on one die", () => {
    expect(errorsOf(raw())).toEqual([]);
    expect(errorsOf(raw({ costs: [] })).join()).toMatch(/costs is a list of 1 to 4 lines/);
    expect(errorsOf(raw({ costs: ["  "] })).join()).toMatch(/a cost is text of 1 to 120 characters/);
    expect(errorsOf(raw({ costs: ["x".repeat(121)] })).join()).toMatch(/a cost is text/);
    expect(errorsOf(raw({ costs: ["a", "b", "c", "d", "e"] })).join()).toMatch(/costs is a list/);
    expect(errorsOf(raw({ twist_cue: "a guard looks up" })).join()).toMatch(/a twist cue needs at least two dice/);
    expect(errorsOf(raw({ twist: "x" })).join()).toMatch(/twist/);
  });
});
