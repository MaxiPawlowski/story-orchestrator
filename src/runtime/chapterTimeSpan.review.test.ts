jest.mock("@services/STAPI", () => ({
  showChoicePopup: jest.fn(),
  showTextPopup: jest.fn(),
  registerHostMacro: jest.fn(),
  unregisterHostMacro: jest.fn(),
}));

import * as sagaMini from "../../test/fixtures/chapters-mini.story.json";
import { parseStoryOrThrow, type EngineState, type NormalizedStory, type Story } from "@engine/index";
import type { DerivedRecord } from "@memory/derived";
import type { ChapterRecord, MemoryEntry } from "@memory/types";
import { chaptersFrom } from "@memory/chapterUnfold";
import { buildChapterView } from "./chapters";
import { ChapterSeal, type ChapterSealDeps, type SealAt } from "./chapterSeal";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";
import { sanitizeMemory } from "./extras";
import { buildAwayRecap } from "./awayRecap";
import type { MemoryRuntimeState, RuntimeExtras } from "./types";

const TIMES = ["morning", "afternoon", "evening", "night"];
const base = JSON.parse(JSON.stringify({ ...sagaMini, default: undefined })) as Story;
const clocked = parseStoryOrThrow({ ...base, clock: { times: TIMES, start_part: "evening" } } as Story);
const unclocked = parseStoryOrThrow(base);
const WRITTEN = "SUMMARY:\nthe span was played through.\nSHORT:\nthe span ended.";

const shortTerm = (id: string, messageId: number) => ({
  id, tier: "short_term", type: "detail", text: `summary ${id}`, importance: 2, expiration: "permanent", entities: [], confidence: 1, activationTriggers: [],
  evidence: "", createdAt: messageId, messageId, recallCount: 0, provenance: { source: "extractor", messageId, boundary: messageId, pass: "shortTerm" },
}) as unknown as MemoryEntry;

const later: EngineState = {
  blackboard: { values: { step: 9 }, versions: {}, latched: {} }, activeCheckpointId: "fire", visitedAnchors: [], visitedPath: ["gate", "market", "fire"],
  boundary: 30, checkpointStartedBoundary: 30, checkpointStartedAt: 0, checkpointStartedMessageId: 99, lastMessageId: 99, chatLength: 100,
};

const harness = (story: NormalizedStory) => {
  const context: RunContext = { chatId: "chat-a", storyId: "chapters-mini", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (window = null) => mintToken(context, window), check: (token) => tokenMatches(context, token) };
  let memory = {
    entries: [shortTerm("st1", 4)], arcs: [], ledger: [], epistemic: [], derived: [] as DerivedRecord[], chapters: [] as ChapterRecord[], chronicle: { eras: [] },
    shortTermSummaryEnd: -1, storyStart: 0, settings: { enabled: true, chapters: { seal: true, chronicleTokens: 700 } },
  } as unknown as MemoryRuntimeState;
  let derivedId = 0;
  const deps: ChapterSealDeps = {
    getStory: () => story, getState: () => later, memory: () => memory, patch: (next) => { memory = { ...memory, ...next }; },
    record: (input) => { derivedId += 1; memory = { ...memory, derived: [...memory.derived, { ...input, id: `d${derivedId}`, boundary: 0, messageId: input.messageId ?? 0 } as DerivedRecord] }; },
    model: () => async () => ({ text: WRITTEN }) as never, ownership: () => ownership, closeScene: async () => {}, sceneStart: (to) => to + 1,
    summarizeArcs: async () => true, updateInjection: () => {}, save: async () => {}, roster: () => [], playerName: () => "You", journal: () => {},
    announce: async () => {}, resting: () => (text) => text,
  };
  return { seal: new ChapterSeal(deps), memory: () => memory };
};

const at = (messageId: number, boundary: number, storyTime: number | undefined, checkpoint = "walls"): SealAt => ({
  boundary, messageId, pathLength: 3, path: ["gate", "market", checkpoint], activeCheckpointId: checkpoint,
  blackboard: { step: 3, ...(storyTime === undefined ? {} : { story_time: storyTime }) },
});

const arrival = (story: NormalizedStory) => story.chapterById!.arrival;
const siege = (story: NormalizedStory) => story.chapterById!.siege;

describe("v3.0 35 S2: a chapter record stamps its story-time span when it seals", () => {
  it("stamps from the clock's start to the time at the seal, then from the previous seal on", async () => {
    const h = harness(clocked);
    const first = await h.seal.seal({ chapter: arrival(clocked), part: 1, final: false }, at(10, 10, 5));
    expect(first?.storyTime).toEqual({ from: 2, to: 5 });
    const second = await h.seal.seal({ chapter: siege(clocked), part: 1, final: false }, at(20, 20, 9, "fire"));
    expect(second?.storyTime).toEqual({ from: 5, to: 9 });
    const view = buildChapterView(clocked, "fire", h.memory().chapters, { story_time: 11 });
    expect(view.records.map((record) => record.span)).toEqual(["Day 1, evening to Day 2, afternoon", "Day 2, afternoon to Day 3, afternoon"]);
    expect(view.time).toBe("Day 3, afternoon to night");
  });

  it("keeps the span past boundary 200, when the boundary log no longer holds the chapter's start", async () => {
    const h = harness(clocked);
    const record = await h.seal.seal({ chapter: arrival(clocked), part: 1, final: false }, at(410, 250, 60));
    expect(record?.storyTime).toEqual({ from: 2, to: 60 });
    const stored = sanitizeMemory({ memory: JSON.parse(JSON.stringify(h.memory())) } as unknown as RuntimeExtras);
    expect(stored.chapters?.[0].storyTime).toEqual({ from: 2, to: 60 });
  });

  it("drops with a rolled-back seal: the record leaves, and so does its span", async () => {
    const h = harness(clocked);
    await h.seal.seal({ chapter: arrival(clocked), part: 1, final: false }, at(10, 10, 5));
    const records = h.memory().chapters ?? [];
    const dropped = chaptersFrom(records, 8, []);
    const kept = records.filter((record) => !dropped.has(record.id));
    expect(kept).toEqual([]);
    expect(buildChapterView(clocked, "walls", kept, { story_time: 5 }).records).toEqual([]);
  });

  it("a record sealed before spans shows no span, and is never reconstructed", async () => {
    const h = harness(clocked);
    const record = await h.seal.seal({ chapter: arrival(clocked), part: 1, final: false }, at(10, 10, 5));
    const old = { ...record!, storyTime: undefined };
    const view = buildChapterView(clocked, "fire", [old], { story_time: 7 });
    expect(view.records[0].span).toBeUndefined();
    expect(view.time).toBe("Day 2, night");
  });

  it("a story without a clock stamps nothing and shows no time", async () => {
    const h = harness(unclocked);
    const record = await h.seal.seal({ chapter: arrival(unclocked), part: 1, final: false }, at(10, 10, undefined));
    expect(record?.storyTime).toBeUndefined();
    expect(buildChapterView(unclocked, "fire", h.memory().chapters, {}).time).toBeUndefined();
  });

  it("the away recap's Where you are section carries the story time", () => {
    const narrative = { title: "Story", headline: "Here", text: "", storyTime: "Day 2, night", sections: [{ id: "now" as const, label: "Where you are", lines: ["The walls."] }] };
    expect(buildAwayRecap(narrative, 9 * 3600_000).lines[0]).toBe("Where you are\nThe walls.\nStory time: Day 2, night.");
    expect(buildAwayRecap({ ...narrative, storyTime: undefined }, 9 * 3600_000).lines[0]).toBe("Where you are\nThe walls.");
  });
});
