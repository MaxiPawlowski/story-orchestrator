import { fakeHosts } from "../../../test/support/fakeHosts";
import { sendModel } from "../../../test/support/modelCall";

const reply = { text: "They crossed the river at dusk.", calls: 0, queue: [] as string[], prompts: [] as string[] };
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
  sendConnectionProfileRequest: async (_profile: string, prompt: string) => { reply.calls += 1; reply.prompts.push(prompt); return { ok: true, text: reply.queue.shift() ?? reply.text, finish: "stop" }; },
};

import { ExtractionCoordinator } from "./extractionCoordinator";
import { testOwnership } from "../../../test/findings/testOwnership";

const PREVIOUS = { id: "st-1", text: "Max met Mira at the ford.", tier: "short_term", pinned: false };

function harness(summaryGuard = false) {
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
      getEntities: () => ["Max", "Mira"], chapters: { host: { memory: () => ({ settings: { summaryGuard }, entries: [], ledger: [], arcs: [] }) } },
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

beforeEach(() => { reply.text = "They crossed the river at dusk."; reply.calls = 0; reply.queue = []; reply.prompts = []; });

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
