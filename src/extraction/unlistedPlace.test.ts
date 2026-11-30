import { parseStoryOrThrow } from "@engine/index";
import { parseSharedReadResponse, unlistedPlace } from "./parse";
import { UNLISTED_PLACE_RULE, renderQuestion } from "./question";

const story = parseStoryOrThrow({
  title: "Unlisted", description: "Place fixture.",
  qualities: [
    { key: "location", type: "enum", values: ["harbor", "market"], source: "extractor", rubric: "Where the party is." },
    { key: "mood", type: "enum", values: ["calm", "tense"], source: "extractor", rubric: "Mood." },
  ],
  checkpoints: [{ id: "a", name: "A", objective: "Go.", type: "anchor", start: true }],
  transitions: [],
  roster: [{ id: "wren", name: "Wren" }],
});

describe("v3.0 74 C-scene: an unlisted place", () => {
  test("the location question offers other: <name> when no value fits", () => {
    expect(renderQuestion(story.qualityByKey.location)).toContain(UNLISTED_PLACE_RULE);
    expect(renderQuestion(story.qualityByKey.mood)).not.toContain(UNLISTED_PLACE_RULE);
  });

  test("other: <name> is read as a place label, never as a blackboard value or a rejection", () => {
    const parsed = parseSharedReadResponse('DELTA q=location value="other: the old mill." evidence="They reach the old mill."', story);
    expect(parsed.place).toEqual({ label: "the old mill", evidence: "They reach the old mill." });
    expect(parsed.deltas).toEqual([]);
    expect(parsed.rejected).toEqual([]);
  });

  test("only the location quality, only a short label", () => {
    expect(unlistedPlace(story.qualityByKey.mood, "other: angry")).toBeNull();
    expect(unlistedPlace(story.qualityByKey.location, "other: a b c d e f g h i")).toBeNull();
    expect(unlistedPlace(story.qualityByKey.location, "somewhere new")).toBeNull();
    const parsed = parseSharedReadResponse('DELTA q=location value="somewhere new" evidence="x"', story);
    expect(parsed.rejected.map((row) => row.reason)).toEqual(["invalid value"]);
  });
});
