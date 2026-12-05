import { StoryEngine, parseStoryOrThrow, type PrimitiveValue, type Story } from "@engine/index";
import { composeGame, type GameSources } from "./widgets";
import { sheetGroups } from "./gameSheet";

const story = (): Story => ({
  id: "stats", title: "Stats", description: "Synthetic.",
  roster: [{ id: "arin", name: "Arin" }],
  qualities: [
    { key: "mood", type: "enum", source: "extractor", rubric: "Mood?", values: ["calm", "tense"], player_labels: { calm: "Calm", tense: "Tense" }, display: { public: true, label: "Mood", as: "word" } },
    { key: "relic", type: "enum", source: "extractor", rubric: "Relic?", values: ["lost", "found"], player_labels: { lost: "Lost", found: "Found" }, display: { public: true, label: "LATER-ARC", as: "word" } },
    { key: "hp", type: "int", source: "extractor", rubric: "Health?", display: { public: true, label: "Health", as: "meter", min: 0, max: 10, hide_when_empty: false } },
  ],
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "Begin." }],
  transitions: [],
} as unknown as Story);

const sources = (values: Record<string, PrimitiveValue>, authorView = false): GameSources => {
  const normalized = parseStoryOrThrow(story());
  const engine = new StoryEngine();
  engine.loadStory(normalized);
  engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: Object.entries(values).map(([q, v]) => ({ q, v, source: "extractor" as const })) });
  engine.commitBoundary({ lastMessageId: 2, chatLength: 3 });
  return { story: normalized, state: engine.serialize(), boundaryLog: engine.stateLog, checks: [], threads: { open: [], resolved: [] }, chat: [], castNames: { arin: "Arin" }, authorView };
};

const labels = (source: GameSources) => composeGame(source).player.statSheet?.body.kind === "meters"
  ? (composeGame(source).player.statSheet?.body as { groups: Array<{ items: Array<{ label: string; text: string }> }> }).groups.flatMap((group) => group.items.map((item) => `${item.label}=${item.text}`))
  : [];

describe("plan 79 owner decision 10: an unwritten public stat stays off player surfaces", () => {
  it("shows written stats and hides unwritten ones on the player's stat sheet", () => {
    expect(labels(sources({ mood: "tense" }))).toEqual(["Mood=Tense", "Health=—"]);
  });

  it("Author view keeps every public stat, unwritten ones as a dash", () => {
    expect(labels(sources({ mood: "tense" }, true))).toEqual(["Mood=Tense", "LATER-ARC=—", "Health=—"]);
  });

  it("an explicit hide_when_empty: false keeps the dash row; a written stat shows", () => {
    const qualities = parseStoryOrThrow(story()).qualities;
    const rows = sheetGroups(qualities, { relic: "found" }, null).flatMap((group) => group.items.map((item) => item.label));
    expect(rows).toEqual(["LATER-ARC", "Health"]);
    expect(sheetGroups(qualities, {}, null, undefined, false, true).flatMap((group) => group.items.map((item) => item.label))).toEqual(["Mood", "LATER-ARC", "Health"]);
  });

  it("the player sheet never names the unreached stat's label", () => {
    expect(JSON.stringify(composeGame(sources({ mood: "calm" })).player)).not.toContain("LATER-ARC");
  });
});
