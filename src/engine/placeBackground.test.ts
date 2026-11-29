import { StoryEngine } from "./engine";
import { sceneBackground } from "./placeBackground";
import { diffStories } from "./storyDiff";
import { parseStory, parseStoryOrThrow } from "./validate";

const json = (extra: Record<string, unknown> = {}) => ({
  id: "trail", title: "Trail", description: "",
  qualities: [
    { key: "location", type: "enum", values: ["road", "forest", "camp"], source: "extractor", rubric: "Where is the party?" },
    { key: "arrived", type: "bool", source: "extractor", rubric: "Arrived?" },
  ],
  checkpoints: [
    { id: "travel", name: "Travel", objective: "", type: "anchor", start: true, effects: { background: "wagons.jpg" } },
    { id: "rest", name: "Rest", objective: "", type: "anchor" },
  ],
  transitions: [{ from: "travel", to: "rest", priority: 1, gate: { q: "arrived", op: "==", v: true } }],
  roster: [],
  place_backgrounds: { road: "road day.jpg", forest: { name: "forest path.jpg" } },
  ...extra,
});

const write = (q: string, v: string | boolean) => ({ source: "extractor" as const, blackboardVersionSum: 0, turnRange: { from: 1, to: 1 }, deltas: [{ q, v, source: "extractor" as const }] });

const pick = (engine: StoryEngine, story: ReturnType<typeof parseStoryOrThrow>) =>
  sceneBackground(story, story.checkpointById[engine.serialize().activeCheckpointId], engine.serialize().blackboard.values, engine.checkpointEntryValue("location"))?.name;

describe("place backgrounds (playtest C23)", () => {
  it("reads the map and shorthand into one shape", () => {
    expect(parseStoryOrThrow(json()).place_backgrounds).toEqual({ road: { name: "road day.jpg" }, forest: { name: "forest path.jpg" } });
  });

  it("refuses a key that is not a location value, a bad value, and a story without a location quality", () => {
    const messages = (input: Record<string, unknown>) => {
      const parsed = parseStory(input);
      return Array.isArray(parsed) ? parsed.map((error) => `${error.path}: ${error.message}`) : [];
    };
    expect(messages(json({ place_backgrounds: { cave: "cave.jpg" } }))).toEqual([expect.stringContaining("place_backgrounds.cave")]);
    expect(messages(json({ place_backgrounds: { road: 3 } }))).toEqual([expect.stringContaining("place_backgrounds.road")]);
    expect(messages(json({ place_backgrounds: "road.jpg" }))).toEqual([expect.stringContaining("place_backgrounds")]);
    const unplaced = json();
    unplaced.qualities = unplaced.qualities.filter((quality) => quality.key !== "location");
    expect(messages(unplaced)).toEqual([expect.stringContaining("does not declare")]);
  });

  it("keeps the beat's background where the beat began, follows the party to a mapped place, and comes back", () => {
    const story = parseStoryOrThrow(json());
    const engine = new StoryEngine({ now: () => 0 });
    engine.loadStory(story, { location: "road" });
    expect(pick(engine, story)).toBe("wagons.jpg");
    engine.enqueue(write("location", "forest"));
    engine.commitBoundary({ lastMessageId: 1, chatLength: 2 });
    expect(pick(engine, story)).toBe("forest path.jpg");
    engine.enqueue(write("location", "camp"));
    engine.commitBoundary({ lastMessageId: 3, chatLength: 4 });
    expect(pick(engine, story)).toBe("wagons.jpg");
    engine.enqueue(write("location", "road"));
    engine.commitBoundary({ lastMessageId: 5, chatLength: 6 });
    expect(pick(engine, story)).toBe("wagons.jpg");
  });

  it("answers from the state after a rollback, so undoing the move undoes the background", () => {
    const story = parseStoryOrThrow(json());
    const engine = new StoryEngine({ now: () => 0 });
    engine.loadStory(story, { location: "road" });
    engine.commitBoundary({ lastMessageId: 1, chatLength: 2 });
    engine.enqueue(write("location", "forest"));
    engine.commitBoundary({ lastMessageId: 3, chatLength: 4 });
    expect(pick(engine, story)).toBe("forest path.jpg");
    engine.rollbackTo(1);
    expect(pick(engine, story)).toBe("wagons.jpg");
  });

  it("enters a new beat where the party stands: a beat without its own background shows the place's", () => {
    const story = parseStoryOrThrow(json());
    const engine = new StoryEngine({ now: () => 0 });
    engine.loadStory(story, { location: "road" });
    engine.enqueue({ ...write("location", "forest"), deltas: [{ q: "location", v: "forest", source: "extractor" }, { q: "arrived", v: true, source: "extractor" }] });
    expect(engine.commitBoundary({ lastMessageId: 1, chatLength: 2 }).activeCheckpointId).toBe("rest");
    expect(engine.checkpointEntryValue("location")).toEqual({ known: true, value: "forest" });
    expect(pick(engine, story)).toBe("forest path.jpg");
  });

  it("falls back to the beat's background at an unmapped place and to the place's when the entry is unknown", () => {
    const story = parseStoryOrThrow(json());
    const travel = story.checkpointById.travel;
    expect(sceneBackground(story, travel, { location: "camp" }, { known: false })?.name).toBe("wagons.jpg");
    expect(sceneBackground(story, travel, { location: "road" }, { known: false })?.name).toBe("road day.jpg");
    expect(sceneBackground({}, travel, { location: "road" }, { known: false })?.name).toBe("wagons.jpg");
    expect(sceneBackground(story, story.checkpointById.rest, { location: "camp" }, { known: false })).toBeUndefined();
  });

  it("is a compatible story change", () => {
    const before = parseStoryOrThrow(json());
    const after = parseStoryOrThrow(json({ place_backgrounds: { road: "road dusk.jpg" } }));
    const engine = new StoryEngine({ now: () => 0 });
    engine.loadStory(before);
    const diff = diffStories(before, after, engine.serialize());
    expect(diff.classification).toBe("compatible");
    expect(diff.entries.map((entry) => entry.code)).toContain("place-backgrounds-changed");
  });
});
