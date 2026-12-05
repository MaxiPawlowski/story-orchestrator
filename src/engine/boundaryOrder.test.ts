import { BOUNDARY_STEPS, StoryEngine, type DerivedQualityView } from "./engine";
import { parseStoryOrThrow } from "./validate";
import { CLOCK_TIME_KEY, codexFactKey, questConsequenceKey } from "./schema";

const bool = (key: string, source: "code" | "extractor" = "extractor") => ({ key, type: "bool", source, rubric: `Whether ${key} is true.` });
const is = (key: string) => ({ q: key, op: "==", v: true });

const story = () => parseStoryOrThrow({
  title: "Order lab", description: "One planted writer per step.",
  roster: [],
  qualities: [bool("searched"), bool("derived", "code"), bool("rewarded", "code"), { key: "message_count", type: "int", source: "code", rubric: "Messages." }],
  checkpoints: [
    { id: "start", name: "Start", type: "intermediate", start: true, objective: "o" },
    { id: "next", name: "Next", type: "intermediate", objective: "o" },
    { id: "end", name: "End", type: "anchor", objective: "o" },
  ],
  transitions: [
    { from: "start", to: "next", priority: 0, gate: { q: codexFactKey("people", "keeper", "reward"), op: ">=", v: 1 } },
    { from: "next", to: "end", priority: 0, gate: { q: codexFactKey("people", "keeper", "arrived"), op: ">=", v: 1 } },
  ],
  quests: [{ id: "find", title: "Find it", kind: "side", steps: [], done_when: is("searched"), reward: { set: { rewarded: true } } }],
  codex: {
    people: [{ id: "keeper", name: "The keeper", facts: [
      { id: "counted", text: "Counts the messages.", known_when: { q: "message_count", op: ">=", v: 3 } },
      { id: "derived", text: "Sees what the story works out.", known_when: is("derived") },
      { id: "reward", text: "Pays when the job is done.", known_when: is("rewarded") },
      { id: "arrived", text: "Waits at the next place.", known_when: { reached: "next" } },
    ] }],
  },
});

describe("SC2: one fixed per-boundary order", () => {
  test("the order is written once", () => {
    expect(BOUNDARY_STEPS).toEqual(["drain", "counters", "derive", "quests", "latch", "select", "entry", "latch-after-entry"]);
  });

  test("each step sees the one before it, inside a single boundary, and there is never a second transition", () => {
    const seen: DerivedQualityView[] = [];
    const engine = new StoryEngine({ now: () => 0, derive: (view) => { seen.push(view); return view.values.searched === true ? [{ q: "derived", v: true }] : []; } });
    const loaded = story();
    engine.loadStory(loaded);
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: [{ q: "searched", v: true, source: "extractor" }] });
    const result = engine.commitBoundary({ lastMessageId: 2, chatLength: 3 });
    const values = engine.serialize().blackboard.values;
    expect(values.message_count).toBe(3);
    expect(values[questConsequenceKey("find", "done", "reward")]).toBe(1);
    expect(values[codexFactKey("people", "keeper", "counted")]).toBe(1);
    expect(values[codexFactKey("people", "keeper", "derived")]).toBe(1);
    expect(values[codexFactKey("people", "keeper", "reward")]).toBe(1);
    expect(result.fired?.to).toBe("next");
    expect(values[codexFactKey("people", "keeper", "arrived")]).toBe(1);
    expect(engine.serialize().activeCheckpointId).toBe("next");
    expect(seen).toHaveLength(1);
    expect(seen[0].activeCheckpointId).toBe("start");
  });

  test("the next boundary takes the transition the entry pass made possible", () => {
    const engine = new StoryEngine({ now: () => 0 });
    engine.loadStory(story());
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: [{ q: "searched", v: true, source: "extractor" }] });
    engine.commitBoundary({ lastMessageId: 2, chatLength: 3 });
    expect(engine.commitBoundary({ lastMessageId: 4, chatLength: 5 }).fired?.to).toBe("end");
  });

  test("entry (v3.0 81.8, Claude 2026-12-05): the fired transition's time runs first, then the entered checkpoint's own", () => {
    const timed = (first: object, second: object) => parseStoryOrThrow({
      title: "Entry order", description: "Two clock moves in one entry.", roster: [], clock: { times: ["morning", "afternoon", "evening", "night"], start_part: "evening" },
      qualities: [bool("searched")],
      checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "o" }, { id: "next", name: "Next", type: "anchor", objective: "o", effects: { time: second } }],
      transitions: [{ from: "start", to: "next", priority: 0, gate: is("searched"), effects: { time: first } }],
    });
    const after = (first: object, second: object) => {
      const engine = new StoryEngine({ now: () => 0 });
      engine.loadStory(timed(first, second));
      engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: [{ q: "searched", v: true, source: "extractor" }] });
      engine.commitBoundary({ lastMessageId: 2, chatLength: 3 });
      return engine.serialize().blackboard.values[CLOCK_TIME_KEY];
    };
    expect(after({ to: { part: "morning" } }, { advance: { parts: 1 } })).toBe("afternoon");
    expect(after({ advance: { parts: 1 } }, { to: { part: "morning" } })).toBe("morning");
  });

  test("a manual activation runs the latch pass after its entry", () => {
    const engine = new StoryEngine({ now: () => 0 });
    engine.loadStory(story());
    engine.activateCheckpoint("next", { lastMessageId: 1, chatLength: 2 });
    expect(engine.serialize().blackboard.values[codexFactKey("people", "keeper", "arrived")]).toBe(1);
  });
});
