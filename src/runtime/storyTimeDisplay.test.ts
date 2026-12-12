import { StoryEngine, parseStory, parseStoryOrThrow, type PrimitiveValue, type Story } from "@engine/index";
import { deriveLife } from "@engine/life/derive";
import { timeChangeText, timeSpanLabel } from "@engine/life/clock";
import { composeGame, type GameSources } from "./widgets";

const TIMES = ["morning", "afternoon", "evening", "night"];

const raw = (clock: Record<string, unknown> = {}, widgets?: unknown[]): Story => ({
  id: "time", title: "Time", description: "Synthetic.", roster: [{ id: "arin", name: "Arin" }],
  clock: { times: TIMES, start_part: "evening", ...clock },
  qualities: [{ key: "left", type: "bool", source: "extractor", rubric: "Whether the party left." }],
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "Begin." }],
  transitions: [],
  ...(widgets ? { widgets } : {}),
} as unknown as Story);

const sources = (story: Story, reads: Array<Record<string, PrimitiveValue>> = [{}]): GameSources => {
  const normalized = parseStoryOrThrow(story);
  const chat: Array<{ is_user: boolean; mes: string; name: string }> = [];
  const engine = new StoryEngine({ now: () => 0, derive: (view) => deriveLife(normalized, view, chat) });
  engine.loadStory(normalized);
  for (const read of reads) {
    chat.push({ is_user: true, mes: "a line", name: "You" }, { is_user: false, mes: "…", name: "Arin" });
    const deltas = Object.entries(read).map(([q, v]) => ({ q, v, source: "extractor" as const }));
    if (deltas.length) engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas, turnRange: { from: chat.length - 2, to: chat.length - 1 } });
    engine.commitBoundary({ lastMessageId: chat.length - 1, chatLength: chat.length });
  }
  return { story: normalized, state: engine.serialize(), boundaryLog: engine.stateLog, checks: [], threads: { open: [], resolved: [] }, chat, castNames: { arin: "Arin" } };
};

const sheetRows = (source: GameSources) => (composeGame(source).player.statSheet?.body.kind === "meters"
  ? (composeGame(source).player.statSheet?.body as { groups: Array<{ label: string; items: Array<{ label: string; text: string }> }> }).groups
    .flatMap((group) => group.items.map((item) => `${group.label}:${item.label}=${item.text}`))
  : []);

const errorsOf = (story: Story) => {
  const parsed = parseStory(story);
  return Array.isArray(parsed) ? parsed.map((error) => `${error.path}: ${error.message}`) : [];
};

describe("v2.8 plan 50 B1c: the player sees story time only where the author asks", () => {
  it("clock.display adds the time label to the player's stat sheet", () => {
    expect(sheetRows(sources(raw({ display: {} })))).toEqual(["Status:Time=Day 1, evening"]);
    expect(sheetRows(sources(raw({ display: { label: "When", group: "World" } }), [{}, { life_time_read: "night" }]))).toEqual(["World:When=Day 1, night"]);
  });

  it("without clock.display nothing on the player's sheet shows time", () => {
    expect(sheetRows(sources(raw()))).toEqual([]);
  });

  it("refuses a malformed display", () => {
    expect(errorsOf(raw({ display: "yes" }))).toEqual([expect.stringContaining("clock.display")]);
    expect(errorsOf(raw({ display: { label: "" } }))).toEqual([expect.stringContaining("clock.display.label")]);
    expect(errorsOf(raw({ display: { colour: "red" } }))).toEqual([expect.stringContaining("clock.display")]);
  });

  it("a clock widget binds time_part: one segment per time of day, filled up to the current part", () => {
    const widget = { id: "day", kind: "clock", title: "Day", bind: { quality: "time_part" } };
    const view = composeGame(sources(raw({ display: {} }, [widget]))).player.widgets.find((entry) => entry.id === "day");
    expect(view?.body).toMatchObject({ kind: "clock", label: "Day 1, evening", filled: 3, segments: 4, full: false });
  });

  it("refuses a player day clock without clock.display, and allows it for the author", () => {
    const widget = (audience: string) => ({ id: "day", kind: "clock", title: "Day", audience, bind: { quality: "time_part" } });
    expect(errorsOf(raw({}, [widget("player")]))).toEqual([expect.stringContaining("needs clock.display")]);
    expect(errorsOf(raw({}, [widget("author")]))).toEqual([]);
    expect(errorsOf({ ...raw(), clock: { times: [...TIMES, ...TIMES.map((time) => `late ${time}`), ...TIMES.map((time) => `deep ${time}`), "dawn"] }, widgets: [widget("author")] } as unknown as Story))
      .toEqual([expect.stringContaining("2 to 12 times of day")]);
  });
});

describe("v2.8 plan 50 / v3.0 35: one time label helper", () => {
  const clock = { times: TIMES };
  it("words a change within a day, into the next day and past it", () => {
    expect(timeChangeText(clock, undefined, 2, 3)).toBe("evening → night");
    expect(timeChangeText(clock, undefined, 3, 4)).toBe("→ next morning");
    expect(timeChangeText(clock, undefined, 3, 12)).toBe("→ Day 4, morning");
  });

  it("words a span on one day and across days", () => {
    expect(timeSpanLabel(clock, undefined, 0, 0)).toBe("Day 1, morning");
    expect(timeSpanLabel(clock, undefined, 0, 2)).toBe("Day 1, morning to evening");
    expect(timeSpanLabel(clock, undefined, 2, 9)).toBe("Day 1, evening to Day 3, afternoon");
  });
});
