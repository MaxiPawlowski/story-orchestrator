import { StoryEngine, parseStoryOrThrow, type PrimitiveValue } from "@engine/index";
import { AFTERMATH_LINE, readEngagement } from "@pacing/engagement";
import { engagementSignalsFrom, questResolutionMessages } from "./engagementSignals";
import { pacingTrials } from "./stuckLeads";

jest.mock("./settingsStore", () => ({ getGlobalSettings: () => ({ pacing: { engagement: true } }) }));
jest.mock("./roster", () => ({ enabledCharacterIds: () => [] }));

const bool = (key: string) => ({ key, type: "bool", source: "extractor", rubric: `Whether ${key} is true.` });
const is = (key: string) => ({ q: key, op: "==", v: true });

const story = parseStoryOrThrow({
  title: "Resolution lab", description: "Synthetic.",
  roster: [{ id: "miller", name: "Miller" }],
  qualities: [...["asked", "taken", "freed", "fled", "joined"].map(bool), { key: "message_count", type: "int", source: "code", rubric: "Messages so far." }],
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "Begin." }],
  transitions: [],
  quests: [
    {
      id: "rescue", title: "The miller's son", kind: "side", offered_when: is("asked"), visible_when: is("taken"), steps: [{ text: "Find the boy", done_when: is("freed") }],
      resolutions: [
        { id: "freed", label: "Brought the boy home", when: is("freed") },
        { id: "abandoned", label: "Abandoned to the river", when: is("fled") },
      ],
      precedence: ["abandoned", "freed"],
    },
    {
      id: "errand", title: "An errand", kind: "side", offered_when: is("asked"), visible_when: is("joined"),
      resolutions: [{ id: "lapsed", label: "The offer passed", from: ["offered"], when: { q: "message_count", op: ">=", v: 4 } }],
    },
  ],
});

const play = (turns: Array<Record<string, PrimitiveValue>>) => {
  const engine = new StoryEngine({ now: () => 0 });
  engine.loadStory(story);
  turns.forEach((turn, index) => {
    if (Object.keys(turn).length) engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: Object.entries(turn).map(([q, v]) => ({ q, v, source: "extractor" as const })) });
    engine.commitBoundary({ lastMessageId: (index + 1) * 2, chatLength: (index + 1) * 2 + 1 });
  });
  return engine;
};

const memory = { entries: [], ledger: [] };

describe("65 N1: 48 quest resolutions feed EngagementSignals.resolutions", () => {
  it("a quest close is a resolution at the message its boundary consumed, once", () => {
    const engine = play([{ asked: true, taken: true }, { freed: true }, {}, {}]);
    expect(questResolutionMessages(story, engine.stateLog)).toEqual([4]);
    expect(engagementSignalsFrom({ memory, story, log: engine.stateLog }).resolutions).toEqual([4]);
  });

  it("an offer that lapses on time alone is not something coming to a head", () => {
    const engine = play([{ asked: true }, {}, {}]);
    expect(engine.serialize().blackboard.values.quest_errand_closed).toBe("lapsed");
    expect(questResolutionMessages(story, engine.stateLog)).toEqual([]);
  });

  it("no story or no quests: no resolutions, as before", () => {
    const engine = play([{ asked: true, taken: true }, { freed: true }]);
    expect(engagementSignalsFrom({ memory }).resolutions).toEqual([]);
    expect(questResolutionMessages(null, engine.stateLog)).toEqual([]);
  });

  it("rollback equals replay: a rolled-back close leaves no resolution, a replayed one returns", () => {
    const engine = play([{ asked: true, taken: true }, { freed: true }]);
    expect(questResolutionMessages(story, engine.stateLog)).toEqual([4]);
    engine.rollbackTo(1);
    expect(questResolutionMessages(story, engine.stateLog)).toEqual([]);
    const replayed = play([{ asked: true, taken: true }]);
    expect(questResolutionMessages(story, replayed.stateLog)).toEqual(questResolutionMessages(story, engine.stateLog));
  });

  it("the classifier reads the close as aftermath with no tension drop; the line names no quest", () => {
    const engine = play([{ asked: true, taken: true }, { freed: true }]);
    const signals = engagementSignalsFrom({ memory, story, log: engine.stateLog });
    const reading = readEngagement({ ...signals, log: engine.stateLog, tension: [], playerTurns: [{ id: 3, text: "I open the cellar." }], lastMessageId: 4 });
    expect(reading.kind).toBe("aftermath");
    expect(readEngagement({ ...signals, resolutions: [], log: engine.stateLog, tension: [], playerTurns: [{ id: 3, text: "I open the cellar." }], lastMessageId: 4 }).kind).not.toBe("aftermath");
    expect(AFTERMATH_LINE).not.toMatch(/miller|boy|Brought/i);
  });

  it("the runtime wiring hands the playing story and its log to the signals", () => {
    const engine = play([{ asked: true, taken: true }, { freed: true }]);
    const view = { getStory: () => story, getState: () => engine.serialize(), hosts: { roster: {} as never } };
    const trials = pacingTrials(view, { injector: { restingFilter: () => (text: string) => text } }, () => ({ memory, story, log: engine.stateLog }));
    expect(trials.engagementSignals()?.resolutions).toEqual([4]);
  });
});
