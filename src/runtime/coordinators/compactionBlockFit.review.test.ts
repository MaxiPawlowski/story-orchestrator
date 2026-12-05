import { fakeHosts } from "../../../test/support/fakeHosts";
import { sendModel } from "../../../test/support/modelCall";
import { blockRoom } from "../shortTermVerdict";

const reply = { calls: 0, queue: [] as string[], prompts: [] as string[] };
const CHAT = Array.from({ length: 14 }, (_, index) => ({ name: index % 2 ? "Tess" : "Oren", mes: `line ${index}`, is_user: index % 2 === 0 }));

const stapi = {
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null,
  getContext: () => ({ chat: CHAT, chatId: "chat-b", extensionSettings: {}, chatMetadata: {} }),
  getActiveGroup: () => null,
  getCharacterNameById: () => null,
  countTokens: async () => 4,
  sendConnectionProfileRequest: async (_profile: string, prompt: string) => {
    reply.calls += 1;
    reply.prompts.push(prompt);
    return { ok: true, text: reply.queue.shift() ?? "", finish: "stop" };
  },
};

import { ExtractionCoordinator } from "./extractionCoordinator";
import { testOwnership } from "../../../test/findings/testOwnership";

const PREVIOUS = { id: "st-9", text: "Oren met Tess at the ford.", tier: "short_term", pinned: false };
const FIRST = "They crossed the river at dusk.";
const APPENDED = "Oren met Tess at the ford. They crossed the river at dusk and camped by the old mill.";

function harness(tierTokenBudgets?: Record<string, number>) {
  const written: string[] = [];
  const journal: Array<[string, string]> = [];
  const settings = { summaryGuard: true, shorterRetry: true, ...(tierTokenBudgets ? { tierTokenBudgets } : {}) };
  const coordinator = new ExtractionCoordinator({ hosts: fakeHosts(stapi), ownership: testOwnership(),
    getStory: () => ({ title: "S", qualityByKey: {}, checkpointById: {}, roster: [] }),
    getState: () => ({ activeCheckpointId: "cp1", boundary: 3 }),
    getExtraction: () => ({ audits: [], reconciliationEvents: [], judgedReads: [] }),
    model: sendModel(stapi.sendConnectionProfileRequest as never, "p1"),
    memory: {
      enabled: true,
      shortTermSummaryEnd: -1,
      getEntities: () => ["Oren", "Tess"], chapters: { host: { memory: () => ({ settings, entries: [], ledger: [], arcs: [] }) } },
      shortTermEntry: () => PREVIOUS,
      replaceShortTerm: async (entry: { text: string }) => { written.push(entry.text); },
      updateInjection: () => {},
      injector: { restingLines: (text: string) => text },
    },
    getFiredTransitions: () => [],
    getExpansionGateSources: () => [],
    enqueueExtractorDeltas: () => {},
    commitBoundary: async () => {},
    fireSceneBreakReplies: async () => {},
    emitSceneBreak: () => {},
    emitArcsResolved: () => {},
    setStatus: () => {},
    journal: (summary: string, note: string) => { journal.push([summary, note]); },
    persist: async () => {},
    notify: () => {},
  } as never);
  return { coordinator, written, journal };
}

beforeEach(() => { reply.calls = 0; reply.queue = []; reply.prompts = []; });

describe("playtest 75 A: a short-term summary that cannot fit the block it is stored in is refused, never cut back to the old summary", () => {
  it("a keep-names retry that appends to the previous summary past the block budget is refused, so the stored summary is not frozen", async () => {
    reply.queue = [FIRST, APPENDED];
    const run = harness({ short_term: 20 });
    await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(2);
    expect(reply.prompts[1]).toContain("Keep each of them");
    expect(run.written).toEqual([]);
    expect(run.journal).toEqual([["compaction-refused", expect.stringContaining("over-budget")]]);
  });

  it("control: the same retry within the block budget replaces the entry", async () => {
    reply.queue = [FIRST, APPENDED];
    const run = harness({ short_term: 300 });
    await run.coordinator.runShortTermCompaction();
    expect(run.written).toEqual([APPENDED]);
    expect(run.journal).toEqual([]);
  });

  it("an over-block first draft is asked again shorter, with a word target sized to the block", async () => {
    reply.queue = [APPENDED, "Oren and Tess camped by the mill."];
    const run = harness({ short_term: 20 });
    await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(2);
    expect(reply.prompts[1]).toMatch(/Write a shorter one: at most \d+ words/);
    expect(run.written).toEqual(["Oren and Tess camped by the mill."]);
  });

  it("without a block budget the call budget alone decides, as before", async () => {
    reply.queue = [FIRST, APPENDED];
    const run = harness();
    await run.coordinator.runShortTermCompaction();
    expect(run.written).toEqual([APPENDED]);
  });

  it("block room is the tier budget less the block overhead; no budget means no block limit", () => {
    expect(blockRoom({ short_term: 300 })).toBe(298);
    expect(blockRoom({ short_term: 1 })).toBe(1);
    expect(blockRoom(undefined)).toBe(Number.POSITIVE_INFINITY);
    expect(blockRoom({ facts: 800 })).toBe(Number.POSITIVE_INFINITY);
  });
});
