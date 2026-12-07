import { StoryEngine } from "../engine";
import { parseStory, parseStoryOrThrow } from "../validate";
import { rollbackMoved } from "../rollbackDetectors";
import { CLOCK_STORY_TIME_KEY, CLOCK_TIME_KEY, type NormalizedStory } from "../schema";
import { clockMoves } from "./clockLog";

const TIMES = ["morning", "afternoon", "evening", "night"];
const is = (key: string) => ({ q: key, op: "==", v: true });
const bool = (key: string) => ({ key, type: "bool", source: "extractor", rubric: `Whether ${key}.` });

const raw = (patch: { siege?: Record<string, unknown>; aftermath?: Record<string, unknown>; extra?: Record<string, unknown> } = {}): Record<string, unknown> => ({
  title: "Watch lab", description: "Plan 81.8: a jump that belongs to one way in.",
  roster: [],
  clock: { times: TIMES, night: ["night"], start_part: "evening" },
  qualities: [bool("survived"), bool("fled")],
  checkpoints: [
    { id: "siege", name: "Siege", type: "anchor", start: true, objective: "o" },
    { id: "aftermath", name: "Aftermath", type: "anchor", objective: "o", ...(patch.aftermath ?? {}) },
  ],
  transitions: [
    { from: "siege", to: "aftermath", priority: 2, gate: is("survived"), ...(patch.siege ?? {}) },
    { from: "siege", to: "aftermath", priority: 1, gate: is("fled") },
  ],
  ...(patch.extra ?? {}),
});

const START = 2;
const DAWN = { effects: { time: { to: { part: "morning", next_day: true } } } };

const play = (story: NormalizedStory, from = 0) => {
  const engine = new StoryEngine({ now: () => 0 });
  engine.loadStory(story);
  let at = from;
  const turn = (deltas: Record<string, boolean> = {}) => {
    at += 2;
    const reads = Object.entries(deltas).map(([q, v]) => ({ q, v, source: "extractor" as const }));
    if (reads.length) engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: reads, turnRange: { from: at - 1, to: at } });
    return engine.commitBoundary({ lastMessageId: at, chatLength: at + 1 });
  };
  return { engine, turn, values: () => engine.serialize().blackboard.values };
};

const errorsOf = (json: Record<string, unknown>): string[] => {
  const parsed = parseStory(json);
  return Array.isArray(parsed) ? parsed.map((error) => `${error.path}: ${error.message}`) : [];
};

describe("v3.0 81.8: transitions[].effects.time", () => {
  test("validates: a known shape loads, an unknown effect key, a non-object block, a bad shape or no clock is refused", () => {
    expect(errorsOf(raw({ siege: DAWN }))).toEqual([]);
    expect(errorsOf(raw({ siege: { effects: { progress: { anchor: "aftermath", amount: 1 }, time: { advance: { parts: 1 } } } } }))).toEqual([]);
    expect(errorsOf(raw({ siege: { effects: { world_info: { enable: [] } } } }))).toEqual(["transitions.0.effects.world_info: a transition effect is progress or time, not 'world_info'"]);
    expect(errorsOf(raw({ siege: { effects: "dawn" } }))).toEqual(["transitions.0.effects: effects must be an object"]);
    expect(errorsOf(raw({ siege: { effects: { time: { advance: { days: -1 } } } } }))).toEqual([
      "transitions.0.effects.time: time only moves forward: days and parts are whole numbers of at least 0",
    ]);
    expect(errorsOf(raw({ siege: { effects: { time: { to: { part: "dusk" } } } } })).join(" ")).toContain("to.part is one of the times");
    expect(errorsOf({ ...raw({ siege: DAWN }), clock: undefined })).toEqual(["transitions.0.effects.time: effects.time needs a clock: add clock {times}"]);
  });

  test("the way in that carries the jump moves the clock; the other way into the same checkpoint does not", () => {
    const story = parseStoryOrThrow(raw({ siege: DAWN }));
    const survived = play(story);
    survived.turn();
    const start = START;
    expect(survived.turn({ survived: true }).fired?.to).toBe("aftermath");
    expect(survived.values()[CLOCK_STORY_TIME_KEY]).toBe(start + 2);
    expect(survived.values()[CLOCK_TIME_KEY]).toBe("morning");

    const fled = play(story);
    fled.turn();
    expect(fled.turn({ fled: true }).fired?.to).toBe("aftermath");
    expect(fled.values()[CLOCK_STORY_TIME_KEY]).toBe(start);
    expect(fled.values()[CLOCK_TIME_KEY]).toBe("evening");
  });

  test("an author's activation is no transition and takes no transition time", () => {
    const run = play(parseStoryOrThrow(raw({ siege: DAWN })));
    run.turn();
    run.engine.activateCheckpoint("aftermath", { lastMessageId: 5, chatLength: 6 });
    expect(run.values()[CLOCK_STORY_TIME_KEY]).toBe(START);
  });

  test("the transition's time runs before the entered checkpoint's own", () => {
    const story = parseStoryOrThrow(raw({ siege: DAWN, aftermath: { effects: { time: { advance: { parts: 1 } } } } }));
    const run = play(story);
    run.turn();
    const start = START;
    run.turn({ survived: true });
    expect(run.values()[CLOCK_TIME_KEY]).toBe("afternoon");
    expect(run.values()[CLOCK_STORY_TIME_KEY]).toBe(start + 3);
  });

  test("planted control: the opposite order (entry first) would land elsewhere, so the order is observable", () => {
    const story = parseStoryOrThrow(raw({ siege: { effects: { time: { advance: { parts: 1 } } } }, aftermath: { effects: { time: { to: { part: "morning" } } } } }));
    const run = play(story);
    run.turn();
    const start = START;
    run.turn({ survived: true });
    expect(run.values()[CLOCK_TIME_KEY]).toBe("morning");
    expect(run.values()[CLOCK_STORY_TIME_KEY]).toBe(start + 2);
  });

  test("the journal names the transition as the writer, and the move asks for a rollback", () => {
    const story = parseStoryOrThrow(raw({ siege: DAWN }));
    const run = play(story);
    run.turn();
    run.turn({ survived: true });
    expect(clockMoves(story, run.engine.stateLog).map((move) => move.writer)).toEqual(["transition"]);
    const entry = run.engine.stateLog.at(-1)!;
    expect(rollbackMoved(story, entry.before.blackboard.values, entry.after.blackboard.values)).toBe(true);
  });

  test("rollback ≡ replay across the jump", () => {
    const story = parseStoryOrThrow(raw({ siege: DAWN }));
    const script: Array<Record<string, boolean>> = [{}, {}, { survived: true }, {}, {}];
    const whole = play(story);
    script.forEach((deltas) => whole.turn(deltas));
    for (let cut = 1; cut < script.length; cut += 1) {
      const prefix = play(story);
      script.slice(0, cut).forEach((deltas) => prefix.turn(deltas));
      const rewound = play(story);
      script.forEach((deltas) => rewound.turn(deltas));
      expect(rewound.engine.rollbackTo(cut)).toEqual({ ok: true, result: "applied" });
      expect(rewound.values()).toEqual(prefix.values());
      const replay = play(story, cut * 2);
      replay.engine.hydrate(prefix.engine.serialize(), prefix.engine.serializeHistory());
      script.slice(cut).forEach((deltas) => replay.turn(deltas));
      expect(replay.values()).toEqual(whole.values());
    }
  });
});
