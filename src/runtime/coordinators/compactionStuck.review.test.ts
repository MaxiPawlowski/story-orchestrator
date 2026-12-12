import { fakeHosts } from "../../../test/support/fakeHosts";
import { sendModel } from "../../../test/support/modelCall";

const reply = { text: "They crossed the river at dusk.", calls: 0 };
const CHAT: Array<{ name: string; mes: string; is_user: boolean }> = [];
const grow = (length: number) => { while (CHAT.length < length) CHAT.push({ name: CHAT.length % 2 ? "Mira" : "Max", mes: `line ${CHAT.length}`, is_user: CHAT.length % 2 === 0 }); };

const stapi = {
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null,
  getContext: () => ({ chat: CHAT, chatId: "chat-a", extensionSettings: {}, chatMetadata: {} }),
  getActiveGroup: () => null,
  getCharacterNameById: () => null,
  countTokens: async () => 4,
  sendConnectionProfileRequest: async () => {
    reply.calls += 1;
    return { ok: true, text: reply.text, finish: "stop" };
  },
};

import { ExtractionCoordinator } from "./extractionCoordinator";
import { testOwnership } from "../../../test/findings/testOwnership";
import { SHORT_TERM_COMPACTION_MESSAGES } from "@constants/defaults";
import { SHORT_TERM_AGED_MESSAGES } from "@memory/compactionGate";

const ANCHOR = 3;

function harness(previous: { id: string; text: string; tier: string; pinned: boolean } | null) {
  const written: Array<{ text: string; to: number }> = [];
  const journal: Array<[string, string]> = [];
  const coordinator = new ExtractionCoordinator({ hosts: fakeHosts(stapi), ownership: testOwnership(),
    getStory: () => ({ title: "S", qualityByKey: {}, checkpointById: {}, roster: [] }),
    getState: () => ({ activeCheckpointId: "cp1", boundary: 3 }),
    getExtraction: () => ({ audits: [], reconciliationEvents: [], judgedReads: [] }),
    model: sendModel(stapi.sendConnectionProfileRequest as never, "p1"),
    memory: {
      enabled: true,
      shortTermSummaryEnd: ANCHOR,
      getEntities: () => ["Max", "Mira"], chapters: { host: { memory: () => ({ settings: { summaryGuard: true, shorterRetry: true }, entries: [], ledger: [], arcs: [] }) } },
      shortTermEntry: () => previous,
      replaceShortTerm: async (entry: { text: string }, span: { to: number }) => { written.push({ text: entry.text, to: span.to }); },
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

beforeEach(() => { CHAT.length = 0; reply.text = "They crossed the river at dusk."; reply.calls = 0; });

describe("v3.0 71 C42: short-term compaction stuck on dropped-detail (playtest: 103 refusals in a row, window 72-N growing every turn)", () => {
  it("a summary that keeps dropping names is asked once per compaction step, not every turn, and is kept with a quality note once the window is aged", async () => {
    const run = harness({ id: "st-1", text: "Max met Mira at the ford.", tier: "short_term", pinned: false });
    const first = ANCHOR + SHORT_TERM_COMPACTION_MESSAGES;
    const aged = ANCHOR + SHORT_TERM_AGED_MESSAGES;
    const callsAt: number[] = [];
    for (let lastId = first; lastId <= aged; lastId += 1) {
      grow(lastId + 1);
      const before = reply.calls;
      await run.coordinator.runShortTermCompaction();
      if (reply.calls > before) callsAt.push(lastId);
    }
    expect(callsAt).toEqual([first, first + SHORT_TERM_COMPACTION_MESSAGES, aged]);
    expect(reply.calls).toBe(5);
    expect(run.written).toEqual([{ text: "They crossed the river at dusk.", to: aged }]);
    expect(run.journal.map(([kind]) => kind)).toEqual(["compaction-refused", "compaction-refused", "compaction-aged"]);
    expect(run.journal[2][1]).toContain("dropped-detail");
    expect(run.journal[2][1]).toContain("2 names");
    expect(run.journal.map(([, note]) => note).join(" ")).not.toMatch(/Max|Mira/);
  });

  it("control: a summary that keeps the names is accepted at the first step", async () => {
    reply.text = "Max and Mira crossed the river at dusk.";
    const run = harness({ id: "st-1", text: "Max met Mira at the ford.", tier: "short_term", pinned: false });
    grow(ANCHOR + SHORT_TERM_COMPACTION_MESSAGES + 1);
    await run.coordinator.runShortTermCompaction();
    expect(run.written).toEqual([{ text: "Max and Mira crossed the river at dusk.", to: ANCHOR + SHORT_TERM_COMPACTION_MESSAGES }]);
    expect(run.journal).toEqual([]);
  });

  it("C40 side note: a recall disclaimer is never stored as the first summary", async () => {
    reply.text = "I do not recall.";
    const run = harness(null);
    grow(ANCHOR + SHORT_TERM_COMPACTION_MESSAGES + 1);
    await run.coordinator.runShortTermCompaction();
    expect(run.written).toEqual([]);
    expect(run.journal).toEqual([["compaction-refused", expect.stringContaining("refused")]]);
  });
});

describe("plan 85 A2: a rolling summary already past the asked 3-5 sentences is rewritten at the first step, not after 36 messages", () => {
  const FULL = "Max met Mira at the ford. Then Tobin rowed them past the quarry. Later Esk counted the coins twice. At the toll Rook warned them. "
    + "At the gate Wren sold them bread. At dusk Holt opened the lower lock. The party slept in the boathouse.";

  it("a shorter update that drops names is kept with a full note at the first step", async () => {
    reply.text = "Max and Mira left the boathouse at dawn. They crossed the river at dusk. They reached the far bank tired but whole.";
    const run = harness({ id: "st-1", text: FULL, tier: "short_term", pinned: false });
    const first = ANCHOR + SHORT_TERM_COMPACTION_MESSAGES;
    grow(first + 1);
    await run.coordinator.runShortTermCompaction();
    expect(run.written).toEqual([{ text: reply.text, to: first }]);
    expect(run.journal.map(([kind]) => kind)).toEqual(["compaction-full"]);
    expect(run.journal[0][1]).toContain("past the asked 3-5 sentences");
    expect([run.journal[0][1].includes("dropped-detail"), reply.calls]).toEqual([true, 2]);
    expect(run.journal[0][1]).not.toMatch(/Max|Mira|Tobin/);
  });

  it("control: under the asked size the same update is still refused; a refusal is never kept", async () => {
    reply.text = "Max and Mira left the boathouse at dawn. They crossed the river at dusk.";
    const short = harness({ id: "st-1", text: "Max met Mira and Tobin at the ford, and Esk counted the coins while Rook watched.", tier: "short_term", pinned: false });
    grow(ANCHOR + SHORT_TERM_COMPACTION_MESSAGES + 1);
    await short.coordinator.runShortTermCompaction();
    expect(short.written).toEqual([]);
    reply.text = "I'm sorry, but I can't summarize this content.";
    const full = harness({ id: "st-1", text: FULL, tier: "short_term", pinned: false });
    await full.coordinator.runShortTermCompaction();
    expect(full.written).toEqual([]);
  });
});
