import { parseStoryOrThrow, CLOCK_FLASHBACK, CLOCK_READ_KEY } from "@engine/index";
import { deriveScope } from "./scope";
import { renderQuestion } from "./question";
import { keepsLine } from "./focusedRead";
import { parseSharedReadResponse } from "./parse";

const story = (gate: Record<string, unknown>) => parseStoryOrThrow({
  title: "Clock scope", description: "d", roster: [],
  clock: { times: ["morning", "evening", "night"] },
  qualities: [{ key: "left", type: "bool", source: "extractor", rubric: "Left?" }],
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "o" }, { id: "end", name: "End", type: "anchor", objective: "o" }],
  transitions: [{ from: "start", to: "end", priority: 0, gate }],
});

const keys = (gate: Record<string, unknown>) => deriveScope(story(gate), "start", { values: {}, versions: {}, latched: {} }).map((entry) => entry.key);

describe("plan 50 B1a: the read asks for the time of day while a gate waits on story time", () => {
  test.each([["story_day", 3], ["time_of_day", "night"], ["story_time", 4], ["is_night", true]])("a gate on %s puts life_time_read in the read", (key, value) => {
    expect(keys({ all: [{ q: "left", op: "==", v: true }, { q: key, op: key === "story_day" || key === "story_time" ? ">=" : "==", v: value }] })).toContain(CLOCK_READ_KEY);
  });

  test("57 B4 (a): the read lists the flashback marker after the clock's times, and a marker DELTA survives the K4a deltas pass and the parse", () => {
    const clocked = story({ q: "time_of_day", op: "==", v: "night" });
    const question = renderQuestion(clocked.qualityByKey[CLOCK_READ_KEY]);
    expect(question).toContain(`Allowed values: morning, evening, night, ${CLOCK_FLASHBACK}.`);
    expect(question).toContain("no present-time cue");
    const line = `DELTA q=${CLOCK_READ_KEY} value="${CLOCK_FLASHBACK}" evidence="That night, years ago, the docks burned"`;
    expect(keepsLine("deltas", line)).toBe(true);
    expect(parseSharedReadResponse(line, clocked, {}).deltas.map((entry) => entry.delta)).toMatchObject([{ q: CLOCK_READ_KEY, v: CLOCK_FLASHBACK }]);
  });

  test("control: a gate on no time key leaves it out, and no derived time key is ever read", () => {
    expect(keys({ q: "left", op: "==", v: true })).not.toContain(CLOCK_READ_KEY);
    expect(keys({ q: "story_day", op: ">=", v: 3 }).filter((key) => ["story_day", "time_of_day", "story_time", "time_part", "is_night"].includes(key))).toEqual([]);
  });
});
