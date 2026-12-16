import { fakeHosts } from "../../../test/support/fakeHosts";
import { plantedModel, readWith } from "../../../test/support/modelCall";

const stapi = {
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null,
  getContext: () => ({ chat: [], chatId: "chat-a", extensionSettings: {}, chatMetadata: {} }),
  getActiveGroup: () => null,
  getCharacterNameById: () => null,
  countTokens: () => 4,
  capabilityState: async () => "absent",
  DEFAULT_VECTOR_SOURCE: "transformers",
  vectorInsert: async () => {},
  vectorQuery: async () => [],
  vectorPurge: async () => {},
  bindChatLorebook: async () => {},
  ensureLorebook: async () => {},
  loadLorebook: async () => null,
  upsertWIEntry: async () => {},
  disableWIEntry: async () => ({ ok: true, changed: true }),
  setStoryExtensionPrompt: jest.fn(),
  clearStoryExtensionPrompt: jest.fn(),
  MEMORY_INJECTION_KEY_PREFIX: "so-memory-",
};

import { StoryEngine, parseStoryOrThrow, type NormalizedStory } from "@engine/index";
import { runSharedRead } from "@extraction/sharedRead";
import type { SharedReadWindow } from "@extraction/types";
import { buildNameIndex, dropByMessageId, heldUnsourced, highImportanceFacts } from "@memory/index";
import { mintToken, tokenMatches, type RunContext, type RunOwnership, type RunToken } from "../runToken";
import type { MemoryRuntimeState } from "../types";
import { ExtractionCoordinator } from "./extractionCoordinator";
import { MemoryCoordinator } from "./memoryCoordinator";

const story: NormalizedStory = parseStoryOrThrow({
  id: "d3",
  title: "D-3 sourced names",
  description: "Mayor Tull Harrow runs the walled village of Millford.",
  qualities: [{ key: "at_wall", type: "bool", source: "extractor", rubric: "Is the party at the wall?" }],
  checkpoints: [
    { id: "road", name: "Road", objective: "Reach Millford", type: "anchor", start: true },
    { id: "wall", name: "Wall", objective: "Get inside", type: "anchor" },
  ],
  transitions: [{ from: "road", to: "wall", priority: 0, gate: { q: "at_wall", op: "==", v: true } }],
  roster: [{ id: "arin", name: "Arin" }],
});

const LINES = [
  "Max: We walk up to the Millford gate.",
  "Arin: A watchman calls down. \"Elder Vosk is inside. She will have answers.\"",
];

const WINDOW: SharedReadWindow = {
  from: 0,
  to: 1,
  messages: LINES.map((line, index) => {
    const [speaker, ...rest] = line.split(": ");
    return { index, messageId: index, speaker, text: rest.join(": "), isUser: speaker === "Max" };
  }),
};

const ROWS = LINES.map((line) => {
  const [speaker, ...rest] = line.split(": ");
  return { name: speaker, mes: rest.join(": "), is_user: speaker === "Max" };
});

const REPLY = [
  "FACT importance=3 text=\"Elder Vosk is the leader of Millford.\" evidence=\"Elder Vosk is inside.\"",
  "FACT importance=3 text=\"Mayor Tull Harrow runs Millford.\" evidence=\"We walk up to the Millford gate.\"",
  "SCENE_NONE",
].join("\n");

const memoryState = (): MemoryRuntimeState => ({
  entries: [], excluded: [], writeLog: [],
  settings: { enabled: true, epistemicLedgerCapable: false, injectionDepths: { facts: 4, session_details: 3, short_term: 2, scene_history: 6 }, tierBudgets: { facts: 50, session_details: 40, short_term: 10, scene_history: 20 }, tierTokenBudgets: { facts: 400, session_details: 400, short_term: 400, scene_history: 400 } },
  backfill: null, sceneCount: 0, shortTermSummaryEnd: -1, wiWrites: {}, wiBook: null, arcs: [], epistemic: [], ledger: [], canon: null,
  verifyDrops: [], derived: [], conflicts: [], resolvedConflicts: [], pinnedOverflow: 0, storyStart: 0, updatedAt: "t",
});

function harness(nameSources?: (rows: readonly unknown[], to: number) => Promise<ReturnType<typeof buildNameIndex> | null>) {
  const current: RunContext = { chatId: "chat-a", storyId: "d3", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (window = null) => mintToken(current, window), check: (token: RunToken) => tokenMatches(current, token) };
  let memory = memoryState();
  const engine = { activeCheckpointId: "road", boundary: 2, lastMessageId: 1, blackboard: { values: {}, versions: {} } };
  const extraction = { audits: [] as unknown[], reconciliationEvents: [] as unknown[], judgedReads: [] as unknown[] };
  const hosts = { ...fakeHosts(stapi), chat: { ...fakeHosts(stapi).chat, chatRows: () => ROWS } };
  const common = { getStory: () => story, getState: () => engine, model: plantedModel, getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => {}, ownership, judge: () => null, persist: async () => {}, notify: () => {} };
  const memoryCoordinator = new MemoryCoordinator({ ...common, hosts: fakeHosts(stapi), getMemory: () => memory, setMemory: (next: MemoryRuntimeState) => { memory = next; }, enqueueMechanical: () => {} } as never);
  const truth = { on: true, rows: () => ROWS, roster: story.roster, nameSources };
  const extractionCoordinator = new ExtractionCoordinator({ ...common, hosts, truth: () => truth, getExtraction: () => extraction, memory: memoryCoordinator, commitBoundary: async () => {}, fireSceneBreakReplies: async () => {}, emitSceneBreak: () => {}, emitArcsResolved: () => {}, setStatus: () => {} } as never);
  return { memory: () => memory, memoryCoordinator, extractionCoordinator, current, truth };
}

const read = async (reply = REPLY) => {
  const engine = new StoryEngine();
  engine.loadStory(story);
  return runSharedRead({ story, state: engine.serialize(), priority: 0, reason: "d3", window: WINDOW, ...readWith("p1", { debugResponse: reply }) });
};

const sources = async (rows: readonly unknown[], to: number) => buildNameIndex([story.description ?? "", "Arin"],
  (rows as typeof ROWS).slice(0, to + 1).map((row) => ({ text: row.mes, user: row.is_user })));

describe("plan 85 D-3: a read stamps the names a reply made up", () => {
  it("the made-up leader is stamped and kept out of the canon facts; the authored mayor is not", async () => {
    const env = harness(sources);
    const result = await read();
    await env.extractionCoordinator.applyAudit(result.audit, result.facts, result.memory);
    const rows = env.memory().entries.map((entry) => [entry.text, entry.unsourced ?? null]);
    expect(rows).toEqual([["Elder Vosk is the leader of Millford.", ["Elder Vosk"]], ["Mayor Tull Harrow runs Millford.", null]]);
  });

  it("control: without name sources nothing is stamped", async () => {
    const env = harness();
    const result = await read();
    await env.extractionCoordinator.applyAudit(result.audit, result.facts, result.memory);
    expect(env.memory().entries.every((entry) => entry.unsourced === undefined)).toBe(true);
  });

  it("a read whose chat moved while the sources loaded writes nothing", async () => {
    let env: ReturnType<typeof harness>;
    env = harness(async (rows, to) => {
      env.current.chatId = "chat-b";
      return sources(rows, to);
    });
    const result = await read();
    await env.extractionCoordinator.applyAudit(result.audit, result.facts, result.memory);
    expect(env.memory().entries).toEqual([]);
  });
});

describe("v3.0 88 A1/A3: origin, provisional rows, promotion", () => {
  it("records the origin of the line each row's evidence came from", async () => {
    const env = harness(sources);
    const result = await read();
    await env.extractionCoordinator.applyAudit(result.audit, result.facts, result.memory);
    expect(env.memory().entries.map((entry) => entry.provenance.origin)).toEqual(["member", "player"]);
  });

  it("switch off: rows are not stamped", async () => {
    const env = harness(sources);
    env.truth.on = false;
    const result = await read();
    await env.extractionCoordinator.applyAudit(result.audit, result.facts, result.memory);
    expect(env.memory().entries.every((entry) => entry.unsourced === undefined)).toBe(true);
  });

  it("a later player line naming the made-up name promotes the row; a rollback past that line undoes it", async () => {
    const env = harness(sources);
    const result = await read();
    await env.extractionCoordinator.applyAudit(result.audit, result.facts, result.memory);
    env.memoryCoordinator.queue.promoteNamed([{ messageId: 5, text: "Let's find Elder Vosk." }]);
    const vosk = () => env.memory().entries.find((entry) => entry.text.startsWith("Elder Vosk"))!;
    expect(heldUnsourced(vosk())).toBe(false);
    expect(vosk().promotedAt).toEqual([{ name: "Elder Vosk", messageId: 5, boundary: 2 }]);
    expect(heldUnsourced(dropByMessageId({ ...env.memory() }, 5).entries.find((entry) => entry.text.startsWith("Elder Vosk"))!)).toBe(true);
  });
});

describe("v3.0 95 (a): a row whose evidence is not in the window", () => {
  const UNANCHORED = [
    "FACT importance=3 text=\"The party crossed the river.\" evidence=\"We crossed the river.\"",
    "MEMORY type=scene importance=2 expiration=session text=\"The party crossed the river at dusk.\" evidence=\"We crossed the river.\"",
    "FACT importance=3 text=\"Mayor Tull Harrow runs Millford.\" evidence=\"We walk up to the Millford gate.\"",
    "SCENE_NONE",
  ].join("\n");

  it("is kept unanchored: no origin from the window end, held out of the canon facts", async () => {
    const env = harness(sources);
    const result = await read(UNANCHORED);
    await env.extractionCoordinator.applyAudit(result.audit, result.facts, result.memory);
    const rows = env.memory().entries.map((entry) => [entry.text, entry.unanchored ?? false, entry.provenance.origin ?? null, heldUnsourced(entry)]);
    expect(rows).toEqual([
      ["The party crossed the river.", true, null, true],
      ["Mayor Tull Harrow runs Millford.", false, "player", false],
      ["The party crossed the river at dusk.", true, null, true],
    ]);
    expect(highImportanceFacts(env.memory().entries, 10).map((entry) => entry.text)).toEqual(["Mayor Tull Harrow runs Millford."]);
  });

  it("still rolls back with any edit inside its window, and an author lock settles it", async () => {
    const env = harness(sources);
    const result = await read(UNANCHORED);
    await env.extractionCoordinator.applyAudit(result.audit, result.facts, result.memory);
    const river = env.memory().entries.find((entry) => entry.text === "The party crossed the river.")!;
    expect(river.messageId).toBe(WINDOW.to);
    expect(dropByMessageId({ ...env.memory() }, WINDOW.to).entries.find((entry) => entry.id === river.id)?.provenance.validity).not.toBe("live");
    expect(heldUnsourced({ ...river, locked: true })).toBe(false);
  });
});
