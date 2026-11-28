import { fakeHosts } from "../../../test/support/fakeHosts";
import { sendModel } from "../../../test/support/modelCall";

const reply = { text: "They crossed the river at dusk.", calls: 0, queue: [] as string[], prompts: [] as string[], finishes: [] as string[] };
const CHAT = Array.from({ length: 14 }, (_, index) => ({ name: index % 2 ? "Mira" : "Max", mes: `line ${index}`, is_user: index % 2 === 0 }));

const stapi = {
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null,
  getContext: () => ({ chat: CHAT, chatId: "chat-a", extensionSettings: {}, chatMetadata: {} }),
  getActiveGroup: () => null,
  getCharacterNameById: () => null,
  countTokens: async () => 4,
  sendConnectionProfileRequest: async (_profile: string, prompt: string) => {
    reply.calls += 1;
    reply.prompts.push(prompt);
    return { ok: true, text: reply.queue.shift() ?? reply.text, finish: reply.finishes.shift() ?? "stop" };
  },
};

import { ExtractionCoordinator } from "./extractionCoordinator";
import { testOwnership } from "../../../test/findings/testOwnership";

const PREVIOUS = { id: "st-1", text: "Max met Mira at the ford.", tier: "short_term", pinned: false };

function harness(summaryGuard = false, shorterRetry = true) {
  const written: string[] = [];
  const entities: string[][] = [];
  const journal: Array<[string, string]> = [];
  const coordinator = new ExtractionCoordinator({ hosts: fakeHosts(stapi), ownership: testOwnership(),
    getStory: () => ({ title: "S", qualityByKey: {}, checkpointById: {}, roster: [] }),
    getState: () => ({ activeCheckpointId: "cp1", boundary: 3 }),
    getExtraction: () => ({ audits: [], reconciliationEvents: [], judgedReads: [] }),
    model: sendModel(stapi.sendConnectionProfileRequest as never, "p1"),
    memory: {
      enabled: true,
      shortTermSummaryEnd: -1,
      getEntities: () => ["Max", "Mira"], chapters: { host: { memory: () => ({ settings: { summaryGuard, shorterRetry }, entries: [], ledger: [], arcs: [] }) } },
      shortTermEntry: () => PREVIOUS,
      replaceShortTerm: async (entry: { text: string; entities: string[] }) => { written.push(entry.text); entities.push(entry.entities); },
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
  return { coordinator, written, journal, entities };
}

beforeEach(() => { reply.text = "They crossed the river at dusk."; reply.calls = 0; reply.queue = []; reply.prompts = []; reply.finishes = []; });

describe("v2.8 69 K1: a refused compaction keeps the previous short-term entry", () => {
  it.each([
    ["empty", "   "],
    ["longer-than-inputs", `${PREVIOUS.text} ${CHAT.map((row) => `${row.name}: ${row.mes}`).join(" ")} and then everything again in more words`],
  ])("a %s summary is refused, journalled, and the previous entry survives", async (reason, text) => {
    reply.text = text;
    const run = harness();
    await run.coordinator.runShortTermCompaction();
    expect(run.written).toEqual([]);
    expect(run.journal).toEqual([["compaction-refused", expect.stringContaining(reason)]]);
  });

  it("control: a valid summary replaces the entry", async () => {
    const run = harness();
    await run.coordinator.runShortTermCompaction();
    expect(run.written).toEqual(["They crossed the river at dusk."]);
    expect(run.journal).toEqual([]);
  });

  it("the same refused input is retried once, then not asked again", async () => {
    reply.text = "  ";
    const run = harness();
    for (let attempt = 0; attempt < 4; attempt += 1) await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(2);
    expect(run.written).toEqual([]);
  });
});

describe("v3.0 41 A2: the collapse guard refuses a summary that loses a name nothing else holds (memory.summaryGuard)", () => {
  it("refuses, journals the reason with a count only, and keeps the previous entry", async () => {
    const run = harness(true);
    await run.coordinator.runShortTermCompaction();
    expect(run.written).toEqual([]);
    expect(run.journal).toEqual([["compaction-refused", expect.stringContaining("dropped-detail")]]);
  });

  it("an accepted summary records the names it holds on the row", async () => {
    reply.text = "Max and Mira crossed the river at dusk.";
    const run = harness(true);
    await run.coordinator.runShortTermCompaction();
    expect(run.entities).toEqual([["Max", "Mira"]]);
  });

  it("switch off: today's behaviour, the summary replaces the entry with no entities", async () => {
    const run = harness(false);
    await run.coordinator.runShortTermCompaction();
    expect(run.written).toEqual(["They crossed the river at dusk."]);
    expect(run.entities).toEqual([[]]);
  });
});

describe("v3.0 64 D3: a dropped-detail refusal retries once at once, naming what was dropped", () => {
  const KEEP = "Keep each of them: Max, Mira.";

  it("asks again naming the dropped names; the accepted retry replaces the entry and nothing is journalled", async () => {
    reply.queue = ["They crossed the river at dusk.", "Max and Mira crossed the river at dusk."];
    const run = harness(true);
    await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(2);
    expect(reply.prompts[0]).not.toContain("Keep each of them");
    expect(reply.prompts[1]).toContain(KEEP);
    expect(reply.prompts[1].replace(/^.*Keep each of them.*\n/m, "")).toBe(reply.prompts[0]);
    expect(run.written).toEqual(["Max and Mira crossed the river at dusk."]);
    expect(run.journal).toEqual([]);
  });

  it("a refused retry is journalled once with a count and no name, and the same input is not asked again", async () => {
    const run = harness(true);
    for (let attempt = 0; attempt < 4; attempt += 1) await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(2);
    expect(run.written).toEqual([]);
    expect(run.journal).toEqual([["compaction-refused", expect.stringContaining("dropped-detail")]]);
    expect(run.journal[0][1]).not.toMatch(/Max|Mira/);
  });

  it("other refusals are not retried at once", async () => {
    reply.text = "   ";
    const run = harness(true);
    await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(1);
  });
});

describe("v3.0 64 D1: a cut or overlong short-term summary is asked again at once with a smaller word target (memory.shorterRetry)", () => {
  const LONG = `${PREVIOUS.text} ${CHAT.map((row) => `${row.name}: ${row.mes}`).join(" ")} and then everything again in more words`;
  const shorterOf = (prompt: string) => /Write a shorter one: at most (\d+) words/.exec(prompt)?.[1];

  it("an overlong draft is asked again with the shorter line in the dropped-names slot; the accepted retry replaces the entry", async () => {
    reply.queue = [LONG, "They crossed the river at dusk."];
    const run = harness();
    await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(2);
    expect(shorterOf(reply.prompts[0])).toBeUndefined();
    expect(Number(shorterOf(reply.prompts[1]))).toBeGreaterThanOrEqual(40);
    expect(reply.prompts[1].replace(/^The last draft was cut off.*\n/m, "")).toBe(reply.prompts[0]);
    expect(run.written).toEqual(["They crossed the river at dusk."]);
    expect(run.journal).toEqual([]);
  });

  it("a reply cut at its length limit is asked again shorter; a degenerate empty reply is not", async () => {
    reply.queue = ["The river was wide and the night was long and the river was wide", "They crossed the river at dusk."];
    reply.finishes = ["length"];
    const run = harness();
    await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(2);
    expect(shorterOf(reply.prompts[1])).toBeDefined();
    expect(run.written).toEqual(["They crossed the river at dusk."]);
  });

  it("one retry per refused input, shared with the dropped-names retry: a refused shorter retry is journalled once and the input is not asked again", async () => {
    reply.text = LONG;
    const run = harness();
    for (let attempt = 0; attempt < 4; attempt += 1) await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(2);
    expect(run.journal).toEqual([["compaction-refused", expect.stringContaining("longer-than-inputs")]]);
  });

  it("a dropped-names refusal gets the keep line only, never the shorter line too", async () => {
    reply.queue = ["They crossed the river at dusk.", "Max and Mira crossed the river at dusk."];
    const run = harness(true);
    await run.coordinator.runShortTermCompaction();
    expect(reply.prompts[1]).toContain("Keep each of them: Max, Mira.");
    expect(shorterOf(reply.prompts[1])).toBeUndefined();
  });

  it("switch off: an overlong draft waits for the next window, as before", async () => {
    reply.queue = [LONG];
    const run = harness(false, false);
    await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(1);
    expect(run.journal).toEqual([["compaction-refused", expect.stringContaining("longer-than-inputs")]]);
  });
});
