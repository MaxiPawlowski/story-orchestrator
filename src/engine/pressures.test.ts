import { readFileSync } from "fs";
import { join } from "path";
import { StoryEngine } from "./engine";
import { parseStory, parseStoryOrThrow } from "./validate";
import { pressureAtKey, pressureKey, pressureTimeKey, pressureWasKey, type NormalizedStory, type PrimitiveValue, type ValidationError } from "./schema";
import {
  landedThresholds, pressureCrossings, pressureLatches, pressureNearness, pressureWorldInfo, situationDirectorLines, stakeholderLines,
} from "./pressures";
import { ROLLBACK_DETECTORS, rollbackMoved, uncoveredCodeKeys } from "./rollbackDetectors";
import { PRESSURE_TALK_ALONE, PRESSURE_WRITE_CONFLICT } from "./validate/situations";
import { diffStories } from "./storyDiff";

const RAW = JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/situations.story.json"), "utf8")) as Record<string, unknown>;
const STORY = parseStoryOrThrow(RAW);
const FLOOD = pressureKey("mill", "flood");
const SEASON = pressureKey("mill", "season");

type Raw = Record<string, unknown>;
const clone = (): Raw => JSON.parse(JSON.stringify(RAW)) as Raw;
const quest = (raw: Raw) => (raw.quests as Array<Record<string, unknown>>)[0];
const pressure = (raw: Raw, at = 0) => (quest(raw).pressures as Array<Record<string, unknown>>)[at];
const errorsOf = (raw: Raw): ValidationError[] => {
  const parsed = parseStory(raw);
  return Array.isArray(parsed) ? parsed : [];
};
const refused = (raw: Raw, text: string): boolean => errorsOf(raw).some((error) => error.message.includes(text));

const play = (story: NormalizedStory = STORY) => {
  const engine = new StoryEngine({ now: () => 0 });
  engine.loadStory(story);
  let message = -1;
  const turn = (deltas: Record<string, PrimitiveValue> = {}) => {
    message += 2;
    const entries = Object.entries(deltas).map(([q, v]) => ({ q, v, source: "extractor" as const }));
    if (entries.length) engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: entries, turnRange: { from: message - 1, to: message } });
    return engine.commitBoundary({ lastMessageId: message, chatLength: message + 1 });
  };
  return { engine, turn, values: () => engine.serialize().blackboard.values };
};

describe("v3.0 49: situation fields and pressures validate", () => {
  it("compiles the pressure value, rule memories and threshold latches as code keys, the value seeded at 0 and clamped to max", () => {
    expect(STORY.qualityByKey[FLOOD]).toMatchObject({ type: "int", source: "code", range: [0, 4], step_rule: { start: 0 } });
    expect(STORY.qualityByKey[pressureWasKey("mill", "flood", 0)]).toMatchObject({ type: "bool", source: "code" });
    expect(STORY.qualityByKey[pressureWasKey("mill", "flood", 1)]).toMatchObject({ type: "bool", source: "code" });
    expect(STORY.qualityByKey[pressureTimeKey("mill", "season", 0)]).toMatchObject({ type: "int", source: "code" });
    expect(STORY.qualityByKey[pressureAtKey("mill", "flood", 4)]).toMatchObject({ latching: true });
    expect(STORY.quests?.[0]).toMatchObject({ stakes: expect.stringContaining("bread"), discoveries: ["people:odo.debt"] });
  });

  it("refuses an unknown stakeholder, an unknown discovery, a time rule without a clock and a pressure that moves on talk alone", () => {
    const cases: Array<[(raw: Raw) => void, string]> = [
      [(raw) => { quest(raw).stakeholders = [{ who: "nobody", wants: "x" }]; }, "'nobody' is not a roster id or a faction id"],
      [(raw) => { quest(raw).discoveries = ["people:odo.secret"]; }, "is not a fact in the codex"],
      [(raw) => { quest(raw).discoveries = ["odo.debt"]; }, "a discovery names a codex fact"],
      [(raw) => { delete raw.clock; }, "a story-time rule needs the story clock"],
      [(raw) => { pressure(raw).advance = [{ when: { q: "message_count", op: ">=", v: 10 } }]; }, PRESSURE_TALK_ALONE],
      [(raw) => { pressure(raw).advance = [{ when: { all: [{ q: "dam_damaged", op: "==", v: true }, { q: "player_turns_in_checkpoint", op: ">", v: 3 }] } }]; }, PRESSURE_TALK_ALONE],
      [(raw) => { pressure(raw).advance = [{ when: { not: { q: "dam_damaged", op: "==", v: true } } }]; }, "holds before anything happens"],
      [(raw) => { pressure(raw).advance = [{ every: { weeks: 1 } }]; }, "every is {parts: n} or {days: n}"],
      [(raw) => { pressure(raw).id = "flood_two"; }, "lowercase slug without underscores"],
      [(raw) => { pressure(raw).max = 20; }, "max is a whole number from 1 to 12"],
      [(raw) => { pressure(raw).at = [{ value: 5 }]; }, "value is a whole number from 1 to max"],
      [(raw) => { pressure(raw).at = [{ value: 2 }, { value: 2 }]; }, "two thresholds at 2"],
      [(raw) => { (raw.qualities as unknown[]).push({ key: "pressure_x", type: "int", source: "code", rubric: "x" }); }, "kept for quest pressures"],
    ];
    for (const [plant, text] of cases) {
      const raw = clone();
      plant(raw);
      expect([text, refused(raw, text)]).toEqual([text, true]);
    }
    expect(errorsOf(clone())).toEqual([]);
  });

  it("I6: a threshold sets code qualities only, never a quest latch, standing, the clock, a promise or a pressure, and never a key a consequence writes as a literal", () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ mill_saved: true }, "a reward writes only a declared code quality"],
      [{ quest_mill_closed: "done" }, "kept for a quest's state"],
      [{ rep_guild: { add: -1 } }, "never writes faction standing"],
      [{ story_time: 4 }, "never moves the story clock"],
      [{ [SEASON]: 3 }, "a threshold never moves a pressure"],
    ];
    for (const [set, text] of cases) {
      const raw = clone();
      (pressure(raw).at as Array<Record<string, unknown>>)[0].set = set;
      expect([text, refused(raw, text)]).toEqual([text, true]);
    }
    const clash = clone();
    quest(clash).reward = { set: { bridge_open: true } };
    expect(refused(clash, PRESSURE_WRITE_CONFLICT)).toBe(true);
    const adds = clone();
    quest(adds).reward = { set: { town_worry: { add: 2 } } };
    expect(refused(adds, PRESSURE_WRITE_CONFLICT)).toBe(false);
  });

  it("binds a clock widget to a pressure without a public display, and refuses any other widget on it", () => {
    expect(STORY.widgets?.[0]).toMatchObject({ kind: "clock", bind: { quality: FLOOD } });
    const meters = clone();
    (meters.widgets as Array<Record<string, unknown>>)[0] = { id: "river", kind: "meters", title: "The river", bind: { quality: FLOOD } };
    expect(refused(meters, "a quest pressure shows only on a clock widget")).toBe(true);
    const tiny = clone();
    pressure(tiny).max = 1;
    pressure(tiny).at = [{ value: 1 }];
    expect(refused(tiny, "a clock shows a pressure whose max is at least 2")).toBe(true);
  });
});

describe("v3.0 49: pressures move on gate edges and story time, once per reply", () => {
  it("counts a gate once per false-to-true edge, recedes on its own rule and stays inside 0..max", () => {
    const { turn, values } = play();
    turn({ dam_damaged: true });
    expect(values()[FLOOD]).toBe(1);
    turn();
    turn({ dam_damaged: true });
    expect(values()[FLOOD]).toBe(1);
    turn({ dam_damaged: false });
    turn({ dam_damaged: true });
    expect(values()[FLOOD]).toBe(2);
    turn({ sandbags_laid: true, dam_damaged: false });
    expect(values()[FLOOD]).toBe(1);
    for (let index = 0; index < 6; index += 1) { turn({ dam_damaged: true, sandbags_laid: false }); turn({ dam_damaged: false }); }
    expect(values()[FLOOD]).toBe(4);
  });

  it("latches a threshold once at the reply it is reached, applies its set, and keeps the latch when the pressure falls back", () => {
    const { turn, values } = play();
    turn({ dam_damaged: true });
    turn({ dam_damaged: false });
    const reached = turn({ dam_damaged: true }).boundary;
    expect(values()[pressureAtKey("mill", "flood", 2)]).toBe(reached);
    expect(values().town_worry).toBe(1);
    turn({ sandbags_laid: true, dam_damaged: false });
    turn({ sandbags_laid: false });
    turn({ sandbags_laid: true });
    expect(values()[FLOOD]).toBe(0);
    expect(values()[pressureAtKey("mill", "flood", 2)]).toBe(reached);
    turn({ dam_damaged: true });
    turn({ dam_damaged: false });
    turn({ dam_damaged: true });
    expect(values().town_worry).toBe(1);
  });

  it("counts story time from the reply it first sees, one step a day, never twice for a transition reply", () => {
    const { turn, values } = play();
    turn();
    expect(values()[pressureTimeKey("mill", "season", 0)]).toBe(0);
    turn({ left_mill: true });
    expect(values().story_time).toBe(4);
    expect(values()[SEASON]).toBe(0);
    turn();
    expect(values()[SEASON]).toBe(1);
    turn();
    expect(values()[SEASON]).toBe(1);
  });

  it("D floor: 50 idle replies move no pressure (the clock is not moved by talk)", () => {
    const { engine, turn, values } = play();
    turn();
    const after = { ...values() };
    for (let index = 0; index < 50; index += 1) turn();
    const keys = Object.keys(STORY.qualityByKey).filter((key) => key.startsWith("pressure_"));
    expect(keys.map((key) => values()[key])).toEqual(keys.map((key) => after[key]));
    expect(values()[FLOOD]).toBe(0);
    expect(values()[SEASON]).toBe(0);
    expect(engine.stateLog.slice(-49).some((entry) => rollbackMoved(STORY, entry.before.blackboard.values, entry.after.blackboard.values))).toBe(false);
  });

  it("A6: a fired transition and a manual activation each count a gate edge once, the after-entry latch pass skips pressures", () => {
    const fired = play();
    fired.turn({ dam_damaged: true, left_mill: true });
    expect(fired.engine.serialize().activeCheckpointId).toBe("next_day");
    expect(fired.values()[FLOOD]).toBe(1);
    const manual = play();
    manual.engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: [{ q: "dam_damaged", v: true, source: "extractor" }] });
    manual.engine.activateCheckpoint("next_day", { lastMessageId: 1, chatLength: 2 });
    expect(manual.values()[FLOOD]).toBe(1);
    expect(pressureLatches(STORY, { boundary: 3, phase: "after-entry", values: { dam_damaged: true } })).toEqual([]);
  });

  it("freezes once the quest closes, and with the switch off", () => {
    const closed = play();
    closed.turn({ mill_offered: true, mill_taken: true });
    closed.turn({ mill_saved: true, dam_damaged: true });
    expect(closed.values().quest_mill_closed).toBe("done");
    expect(closed.values()[FLOOD]).toBe(0);
    const off = play();
    off.engine.usePressureSwitch(() => false);
    off.turn({ dam_damaged: true });
    expect(off.values()[FLOOD]).toBe(0);
    expect(pressureLatches(STORY, { boundary: 1, pressures: false, values: { dam_damaged: true } })).toEqual([]);
  });
});

describe("v3.0 49: rollback, shuffle and projections", () => {
  it("covers every compiled pressure key with the situations detector", () => {
    const authored = new Set((RAW.qualities as Array<{ key: string }>).map((quality) => quality.key));
    expect(uncoveredCodeKeys(STORY, authored).filter((key) => key.startsWith("pressure_"))).toEqual([]);
    const detector = ROLLBACK_DETECTORS.find((entry) => entry.id === "situations");
    expect(detector?.keys(STORY)).toEqual(expect.arrayContaining([FLOOD, SEASON, pressureAtKey("mill", "flood", 4)]));
    expect(detector?.moved(STORY, { [FLOOD]: 0 }, { [FLOOD]: 1 })).toBe(true);
  });

  const KEYS = ["dam_damaged", "sandbags_laid", "left_mill", "mill_offered", "mill_taken", "saw_river"];
  const lcg = (seed: number) => {
    let state = seed;
    return () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
  };
  const turnsFor = (random: () => number, count: number) => Array.from({ length: count }, () =>
    Object.fromEntries(KEYS.filter(() => random() < 0.35).map((key) => [key, random() < 0.6])) as Record<string, PrimitiveValue>);
  const run = (story: NormalizedStory, turns: Array<Record<string, PrimitiveValue>>) => {
    const { engine, turn } = play(story);
    turns.forEach((deltas) => turn(deltas));
    return engine;
  };
  const SEEDS = Array.from({ length: 100 }, (_, index) => index * 7919 + 17);

  it("D floor: shuffling pressures, rules and thresholds changes no boundary log (100 seeds)", () => {
    for (const seed of SEEDS) {
      const random = lcg(seed);
      const turns = turnsFor(random, 30);
      const raw = clone();
      const pressures = [...(quest(raw).pressures as Array<Record<string, unknown>>)].reverse()
        .map((entry) => ({ ...entry, at: [...(entry.at as unknown[])].reverse() }));
      quest(raw).pressures = pressures;
      const left = run(STORY, turns).stateLog.map((entry) => entry.after.blackboard.values);
      const right = run(parseStoryOrThrow(raw), turns).stateLog.map((entry) => entry.after.blackboard.values);
      expect(right).toEqual(left);
    }
  });

  it("D floor: rolling back to a random boundary equals replaying to it (100 seeds)", () => {
    for (const seed of SEEDS) {
      const random = lcg(seed);
      const turns = turnsFor(random, 30);
      const full = run(STORY, turns);
      const cut = 1 + Math.floor(random() * (turns.length - 1));
      const reopened = new StoryEngine({ now: () => 0 });
      reopened.loadStory(STORY);
      reopened.hydrate(full.serialize(), full.serializeHistory());
      reopened.rollbackTo(cut);
      expect(reopened.serialize().blackboard.values).toEqual(run(STORY, turns.slice(0, cut)).serialize().blackboard.values);
    }
  });

  it("projects a crossing for 52 and nearness for 51 from one pressure state", () => {
    const { engine, turn, values } = play();
    turn({ dam_damaged: true });
    expect(pressureNearness(STORY, values())).toEqual([expect.objectContaining({ id: "mill:flood", value: 1, next: 2, cue: "the lower fields flood", urgency: 0.5 })]);
    turn({ dam_damaged: false });
    turn({ dam_damaged: true });
    expect(pressureCrossings(STORY, engine.stateLog)).toEqual([{ label: "The rising river", messageId: 5, cue: "the lower fields flood" }]);
    const last = engine.stateLog.at(-1);
    expect(last && landedThresholds(STORY, last.before.blackboard.values, last.after.blackboard.values).map((item) => item.key)).toEqual([pressureAtKey("mill", "flood", 2)]);
    expect(pressureNearness(STORY, values())).toEqual([expect.objectContaining({ value: 2, next: 4, cue: "the bridge goes under" })]);
    turn({ sandbags_laid: true, dam_damaged: false });
    expect(pressureNearness(STORY, values())).toEqual([]);
  });

  it("joins a reached threshold's world_info to the earned switches and the gated census", () => {
    const raw = clone();
    (pressure(raw).at as Array<Record<string, unknown>>)[1].effects = { world_info: { enable: { lorebook: "Valley", comments: ["Bridge under water"] } } };
    const story = parseStoryOrThrow(raw);
    expect(pressureWorldInfo(story, {})).toEqual([]);
    expect(pressureWorldInfo(story, { [pressureAtKey("mill", "flood", 4)]: 3 })).toEqual([{ enable: { lorebook: "Valley", comments: ["Bridge under water"] } }]);
  });

  it("asks keep-or-restart when a reached threshold's effects change", () => {
    const raw = clone();
    (pressure(raw).at as Array<Record<string, unknown>>)[1].effects = { world_info: { enable: { lorebook: "Valley", comments: ["Bridge under water"] } } };
    const next = clone();
    (pressure(next).at as Array<Record<string, unknown>>)[1].effects = { world_info: { enable: { lorebook: "Valley", comments: ["Bridge gone"] } } };
    const diff = diffStories(parseStoryOrThrow(raw), parseStoryOrThrow(next), { blackboard: { values: { [pressureAtKey("mill", "flood", 4)]: 2 } } } as never);
    expect(diff.entries.map((entry) => entry.code)).toContain("quest-threshold-effects-changed-reached");
  });
});

describe("v3.0 49: who hears the situation", () => {
  it("gives a stakeholder's want only to that member, a faction's want to its members, and stakes with it", () => {
    expect(stakeholderLines(STORY, {}, "miller")).toEqual([
      "- In \"The flooded mill\", you want: to keep the mill in his family",
      "- In \"The flooded mill\", your group, The Millers' Guild, wants: the mill under guild rules before the harvest",
      "- What is at stake in \"The flooded mill\": Whoever holds the mill holds the valley's bread through winter.",
    ]);
    expect(stakeholderLines(STORY, {}, "clerk")).toHaveLength(2);
    expect(stakeholderLines(STORY, {}, "ferry")).toEqual([]);
    expect(stakeholderLines(STORY, { quest_mill_closed: "done" }, "miller")).toEqual([]);
  });

  it("gives the director one line per open quest with its stakes and wants", () => {
    expect(situationDirectorLines(STORY, {})).toEqual([
      "The flooded mill: at stake, Whoever holds the mill holds the valley's bread through winter.; Odo wants to keep the mill in his family; The Millers' Guild wants the mill under guild rules before the harvest",
    ]);
    expect(situationDirectorLines(STORY, { quest_mill_closed: "done" })).toEqual([]);
  });
});
