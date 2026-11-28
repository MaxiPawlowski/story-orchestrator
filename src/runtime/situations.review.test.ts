import { readFileSync } from "fs";
import { join } from "path";
import { StoryEngine, gatedWorldInfo, parseStoryOrThrow, pressureAtKey, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { DIRECTOR_SITUATIONS_TITLE, renderDirectorPrompt } from "@generation/living/prompt";
import { buildCandidates } from "@generation/living/candidates";
import { composeGame, type GameSources } from "./widgets";
import { directorInput } from "./livingUnit";
import type { LivingInputs } from "./livingInputs";
import { candidateSources } from "./directorChoice";
import { pressureCrossingsFrom } from "./engagementSignals";
import { earnedWorldInfo } from "./worldInfoGates";
import { setSituationSwitches } from "./situationSwitch";

const RAW = JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/situations.story.json"), "utf8")) as Record<string, unknown>;
const STORY = parseStoryOrThrow(RAW);
const STAKES = "Whoever holds the mill holds the valley's bread through winter.";
const WANTS = ["to keep the mill in his family", "the mill under guild rules before the harvest"];

const run = (story: NormalizedStory, turns: Array<Record<string, PrimitiveValue>>) => {
  const engine = new StoryEngine({ now: () => 0 });
  engine.loadStory(story);
  turns.forEach((deltas, at) => {
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: Object.entries(deltas).map(([q, v]) => ({ q, v, source: "extractor" as const })), turnRange: { from: at * 2, to: at * 2 + 1 } });
    engine.commitBoundary({ lastMessageId: at * 2 + 1, chatLength: at * 2 + 2 });
  });
  return engine;
};

const sources = (story: NormalizedStory, engine: StoryEngine): GameSources => ({
  story, state: engine.serialize(), boundaryLog: engine.stateLog, checks: [], threads: { open: [], resolved: [] }, chat: [], castNames: { miller: "Odo", clerk: "Wren", ferry: "Pell" },
});

const inputs: LivingInputs = {
  canon: "", openThreads: [], resolvedThreads: [], plans: [], refused: null, playerNames: [], tension: null, restatesSecret: () => false, scrub: (text) => text,
};

const ESCALATE: Array<Record<string, PrimitiveValue>> = [{ mill_offered: true, mill_taken: true }, { dam_damaged: true }, { dam_damaged: false }, { dam_damaged: true }];

afterEach(() => setSituationSwitches({ situations: () => true, pressures: () => true }));

describe("v3.0 49 player-clean: stakes and wants never reach a player surface", () => {
  it("shows the pressure only on its bound clock, only while visible_when holds, and never the stakes, wants or threshold labels", () => {
    const hidden = composeGame(sources(STORY, run(STORY, ESCALATE))).player.widgets;
    expect(hidden.find((view) => view.id === "river")).toBeUndefined();
    const engine = run(STORY, [...ESCALATE, { saw_river: true }]);
    const player = composeGame(sources(STORY, engine)).player;
    const clock = player.widgets.find((view) => view.id === "river");
    expect(clock?.body).toMatchObject({ kind: "clock", label: "The rising river", filled: 2, segments: 4, full: false });
    const text = JSON.stringify(player);
    for (const secret of [STAKES, ...WANTS, "the lower fields flood", "the bridge goes under"]) expect(text).not.toContain(secret);
  });
});

describe("v3.0 49 N2: one pressure state, two projections", () => {
  it("feeds a crossing to the engagement read, dropping a cue the resting filter would change, and nothing with the switch off", () => {
    const engine = run(STORY, ESCALATE);
    expect(pressureCrossingsFrom({ story: STORY, log: engine.stateLog })).toEqual([{ label: "The rising river", messageId: 7, cue: "the lower fields flood" }]);
    expect(pressureCrossingsFrom({ story: STORY, log: engine.stateLog, scrub: (text) => text.replace("fields", "[withheld]") })).toEqual([{ label: "The rising river", messageId: 7 }]);
    expect(pressureCrossingsFrom({ story: STORY, log: engine.stateLog, scrub: (text) => text.replace("river", "") })).toEqual([]);
    expect(pressureCrossingsFrom({ story: STORY, log: engine.stateLog, pressuresOn: false })).toEqual([]);
  });

  it("offers the director a pressure candidate near its next threshold, with its urgency, and none with the switch off", () => {
    const engine = run(STORY, ESCALATE.slice(0, 2));
    const state = engine.serialize();
    const input = {
      story: STORY, state, frontierId: STORY.startCheckpointId, ids: { chatId: "c", storyId: "s" }, unknownNames: [], scrub: (text: string) => text, prior: [],
      sources: { log: engine.stateLog, refs: [], ledger: [], recordOn: false, tension: [] },
    };
    const found = candidateSources(input, -1);
    expect(found.pressures).toEqual([expect.objectContaining({ id: "mill:flood", urgency: 0.5 })]);
    const seeds = buildCandidates(found, [], (text) => text);
    expect(seeds).toEqual([expect.objectContaining({ source: "p:mill:flood", kind: "pressure", text: expect.stringContaining("The rising river is building toward the lower fields flood") })]);
    expect(candidateSources({ ...input, sources: { ...input.sources, pressuresOn: false } }, -1).pressures).toEqual([]);
  });
});

describe("v3.0 49: the director reads stakes and wants through the resting filter", () => {
  it("adds one situation line per open quest, scrubbed, and none with the switch off", () => {
    const engine = run(STORY, []);
    const render = (scrub: (text: string) => string) => renderDirectorPrompt(directorInput({
      story: STORY, raw: {}, frontierId: STORY.startCheckpointId, state: engine.serialize(), sealsOn: true, inputs: { ...inputs, scrub }, model: (async () => "") as never, debugResponse: null,
    }));
    const prompt = render((text) => text);
    expect(prompt).toContain(DIRECTOR_SITUATIONS_TITLE);
    expect(prompt).toContain(`The flooded mill: at stake, ${STAKES}`);
    expect(render((text) => text.replace(/; The Millers' Guild wants[^]*$/, ""))).not.toContain(WANTS[1]);
    setSituationSwitches({ situations: () => false, pressures: () => true });
    expect(render((text) => text)).not.toContain(DIRECTOR_SITUATIONS_TITLE);
  });
});

describe("v3.0 49: threshold world_info joins the story's gated entries and the earned switches", () => {
  it("counts a threshold's entries as gated and switches them on only once it is reached", () => {
    const raw = JSON.parse(JSON.stringify(RAW)) as Record<string, unknown>;
    const quest = (raw.quests as Array<Record<string, unknown>>)[0];
    const flood = (quest.pressures as Array<Record<string, unknown>>)[0];
    (flood.at as Array<Record<string, unknown>>)[1].effects = { world_info: { enable: { lorebook: "Valley", comments: ["Bridge under water"] } } };
    const story = parseStoryOrThrow(raw);
    expect([...(gatedWorldInfo([raw]).get("Valley") ?? [])]).toEqual(["Bridge under water"]);
    expect(earnedWorldInfo(story, {})).toEqual([]);
    expect(earnedWorldInfo(story, { [pressureAtKey("mill", "flood", 4)]: 5 })).toEqual([{ enable: { lorebook: "Valley", comments: ["Bridge under water"] } }]);
  });
});
