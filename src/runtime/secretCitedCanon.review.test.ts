jest.mock("@services/STAPI", () => ({
  showChoicePopup: jest.fn(),
  showTextPopup: jest.fn(),
  registerHostMacro: jest.fn(),
  unregisterHostMacro: jest.fn(),
  getContext: jest.fn(() => ({ chat: [] })),
}));

import { parseStoryOrThrow } from "@engine/index";
import type { ModelAsk } from "@extraction/modelRoute";
import { canonRowHash, heldSecrets, liveRowCheck, renderCanon, sharedTierView, visibleStatements, withoutSecretLines, type ArcEntry, type CitedCanon, type EpistemicEntry, type MemoryEntry } from "@memory/index";
import { CanonSynthesis } from "./canonSynthesis";
import type { CanonView } from "./canonView";
import { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { storySoFar } from "./chapterKit";
import type { ChapterHost } from "./chapterPort";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";

const CAST: Array<[string, string]> = [["narrator", "Narrator"], ["aria", "Aria"], ["bram", "Bram"]];
const SECRET = /silver key|vault/i;

const story = parseStoryOrThrow({
  id: "secret-cited-canon",
  title: "Secret Cited Canon",
  description: "",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }, { id: "b", name: "B", objective: "", type: "anchor" }],
  transitions: [{ from: "a", to: "b", priority: 1, gate: { q: "done", op: "==", v: true } }],
  roster: CAST.map(([id, name]) => ({ id, name })),
});

const row = (id: string, text: string): MemoryEntry => ({
  id, tier: "facts", text, messageId: 10, createdAt: 10, type: "relationship", importance: 2, expiration: "permanent",
  entities: ["Kel"], confidence: 1, activationTriggers: [], evidence: text, recallCount: 0,
}) as unknown as MemoryEntry;

const HIDING = { id: "h-kel", subject: "Kel", tag: "hiding", hiddenFrom: "Bram", content: "that he carries a silver key to the old vault", messageId: 10, createdAt: 10 } as unknown as EpistemicEntry;
const ARIA_KNOWS = { id: "k-aria", subject: "Aria", tag: "knows", content: "Kel carries a silver key to the old vault", messageId: 10, createdAt: 10 } as unknown as EpistemicEntry;
const SECRET_KNOWLEDGE = [HIDING, ARIA_KNOWS];

const WHOLE = "Kel carries a silver key to the old vault.";
const PLAIN = "Kel and Bram fought side by side at the ford.";
const ENTRIES: MemoryEntry[] = [row("whole", WHOLE), row("plain", PLAIN)];
const ARC_REST = "They held the ford until the river fell.";
const ARCS = [{ id: "arc-ford", text: "the ford", status: "resolved", summary: `Kel showed Aria the silver key to the old vault.\n${ARC_REST}` }] as unknown as ArcEntry[];

const CITED: CitedCanon = {
  statements: [
    { part: "happened", text: "Kel and Bram fought side by side at the ford.", cites: ["plain"] },
    { part: "happened", text: "Kel guards an heirloom of his house.", cites: ["whole"] },
    { part: "fact", text: "Kel keeps a silver key for the old vault on his belt.", cites: ["plain"] },
    { part: "state", text: "The company rests by the fallen river.", cites: ["arc-ford"] },
  ],
  rows: { plain: canonRowHash(PLAIN), whole: canonRowHash(WHOLE), "arc-ford": canonRowHash(ARC_REST) },
  basis: "",
};

const BY_CITATION = "Kel guards an heirloom of his house.";
const BY_TEXT = "Kel keeps a silver key for the old vault on his belt.";

function harness(epistemic: EpistemicEntry[], cited: CitedCanon | null = CITED, reply = "happened | Kel and Bram held the ford. [r2]") {
  const context: RunContext = { chatId: "chat-a", storyId: "secret-cited-canon", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (window = null) => mintToken(context, window), check: (token) => tokenMatches(context, token) };
  const prompts: string[] = [];
  const model = async (prompt: string, _ask: ModelAsk) => { prompts.push(prompt); return { text: reply, finish: "stop" as const }; };
  const hosts = {
    prompt: { setStoryExtensionPrompt: () => undefined, clearStoryExtensionPrompt: () => undefined },
    roster: { getActiveGroup: () => ({ id: "g", members: [], disabled_members: [] }), resolveGroupMemberId: (name: string) => `${name}.png`, chatRows: () => [], systemUserName: "SillyTavern System" },
    chat: { chatRows: () => [], lastMessageText: () => "", chatWindow: () => ({ messages: [] }), chatId: () => "chat-a" },
    injection: { getCharacterNameById: (index: number) => CAST[index]?.[1], readInjectedPromptBlocks: () => [] },
  };
  const state = { boundary: 8, lastMessageId: 12, activeCheckpointId: "a", visitedPath: ["a"], visitedAnchors: ["a"], blackboard: { values: {}, versions: {}, latched: {} } };
  let memory = {
    settings: { enabled: true, epistemicLedgerCapable: true, citedCanon: true, chapters: {}, injectionDepths: { facts: 4, session_details: 3, short_term: 2, scene_history: 6 }, tierTokenBudgets: { facts: 5000, session_details: 5000, short_term: 5000, scene_history: 5000 } },
    entries: ENTRIES, epistemic, ledger: [], arcs: ARCS, derived: [], conflicts: [], resolvedConflicts: [], pinnedOverflow: 0, wiWrites: {}, wiBook: null,
    canon: cited ? { text: renderCanon(cited.statements), inputHash: "old", updatedAt: "2026-11-28T00:00:00.000Z", stale: false, sources: [], cited } : null,
    chronicle: { eras: [] }, chapters: [],
  } as Record<string, unknown>;
  const records: Array<Record<string, unknown>> = [];
  const coordinator = new MemoryCoordinator({
    hosts, getStory: () => story, getState: () => state, getMemory: () => memory, setMemory: (next: typeof memory) => { memory = next; },
    getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => undefined, enqueueMechanical: () => undefined,
    ownership, model, judge: () => null, persist: async () => undefined, notify: () => undefined,
  } as never);
  const unfiltered = new CanonSynthesis({
    getStory: () => story, getState: () => state as never, memory: () => memory as never,
    patch: (next) => { memory = { ...memory, ...(next as object) }; }, record: (input) => { records.push(input as never); }, save: async () => {},
    model: () => model, ownership: () => ownership, enabled: () => true, firedTransitions: () => [], facts: () => coordinator.getFacts(),
    restingEntries: (rows) => rows, restingLines: (text) => text,
  });
  const chapterHost = { coordinator, memory: () => memory, deps: { getStory: () => story, getState: () => state } } as unknown as ChapterHost;
  return { coordinator, unfiltered, prompts, chapterHost, records, memory: () => memory };
}

const READERS: Array<[string, (view: CanonView) => string]> = [
  ["getCanon (story_canon macro, curator, expansion)", (view) => view.getCanon()],
  ["getCanonAt (driver)", (view) => view.getCanonAt("b")],
  ["getCanonProse (player Memory tab, recap)", (view) => view.getCanonProse()],
  ["canonText (story-so-far block)", (view) => view.canonText()],
];

describe("v3.0 61 E1: a canon statement citing a held-secret row is absent from every shared reader", () => {
  it.each(READERS)("%s leaves out the statement whose cited row is withheld, though its own words restate nothing", (_label, read) => {
    const run = harness(SECRET_KNOWLEDGE);
    const shown = read(run.coordinator.canon);
    expect(BY_CITATION).not.toMatch(SECRET);
    expect(shown).not.toContain(BY_CITATION);
    expect(shown).not.toMatch(SECRET);
    expect(shown).toContain("Kel and Bram fought side by side at the ford.");
  });

  it.each(READERS)("negative control: %s without the resting view shows the statement citing the secret row", (_label, read) => {
    const run = harness(SECRET_KNOWLEDGE);
    expect(read(run.unfiltered)).toContain(BY_CITATION);
  });

  it("the story-so-far block carries neither statement", () => {
    const run = harness(SECRET_KNOWLEDGE);
    const block = storySoFar(run.chapterHost);
    expect(block).not.toContain(BY_CITATION);
    expect(block).not.toMatch(SECRET);
    expect(block).toContain("Kel and Bram fought side by side at the ford.");
  });

  it("control: with no held secret the statement citing that row is shown", () => {
    const run = harness([ARIA_KNOWS]);
    expect(run.coordinator.canon.getCanon()).toContain(BY_CITATION);
  });
});

describe("v3.0 61 E1 (65 I1): the text-level filter stays as the backstop", () => {
  it.each(READERS)("%s drops a statement citing only allowed rows that still restates the secret", (_label, read) => {
    const run = harness(SECRET_KNOWLEDGE);
    expect(read(run.coordinator.canon)).not.toContain(BY_TEXT);
  });

  it("negative control: the citation check alone keeps that statement; only the text filter removes it", () => {
    const secrets = heldSecrets(SECRET_KNOWLEDGE, CAST.map(([, name]) => name));
    const view = sharedTierView(ENTRIES, secrets, null);
    const resting = (text: string) => withoutSecretLines(text, secrets, null);
    const cited = visibleStatements(CITED, liveRowCheck(view.entries.filter((entry) => !view.withheld.has(entry.id)), ARCS, resting)).map((statement) => statement.text);
    expect(cited).toContain(BY_TEXT);
    expect(cited).not.toContain(BY_CITATION);
    expect(resting(renderCanon(CITED.statements.filter((statement) => cited.includes(statement.text))))).not.toContain(BY_TEXT);
  });
});

describe("v3.0 61 E1: the per-member view is exact on citations", () => {
  const secrets = heldSecrets(SECRET_KNOWLEDGE, CAST.map(([, name]) => name));
  const memberView = (member: readonly string[] | null) => {
    const view = sharedTierView(ENTRIES, secrets, member);
    return visibleStatements(CITED, liveRowCheck(view.entries.filter((entry) => !view.withheld.has(entry.id)), ARCS, (text) => withoutSecretLines(text, secrets, member))).map((statement) => statement.text);
  };

  it("the kept-out member loses the statement citing the secret row; a member who holds the secret keeps it", () => {
    expect(memberView(["bram"])).not.toContain(BY_CITATION);
    expect(memberView(null)).not.toContain(BY_CITATION);
    expect(memberView(["aria"])).toContain(BY_CITATION);
  });
});

describe("v3.0 61 E1 + 64 D2: the previous pick offered to the canon model is the resting view", () => {
  it("the prompt's previous canon holds no statement citing a withheld row and none restating the secret", async () => {
    const run = harness(SECRET_KNOWLEDGE);
    expect(await run.coordinator.canon.regenerateCanon(true)).toBe(true);
    const prompt = run.prompts[0];
    expect(prompt).not.toMatch(SECRET);
    expect(prompt).not.toContain(BY_CITATION);
    expect(prompt).toContain("PREVIOUS CANON:\nhappened | Kel and Bram fought side by side at the ford.");
    expect(prompt).toContain("state | The company rests by the fallen river.");
  });

  it("negative control: without the resting view the previous pick restates the secret", async () => {
    const run = harness(SECRET_KNOWLEDGE);
    await run.unfiltered.regenerateCanon(true);
    expect(run.prompts[0]).toContain(BY_CITATION);
    expect(run.prompts[0]).toMatch(SECRET);
  });

  it("the stored statements cite only rows the prompt numbered, and the record keeps the replaced pick (65 I3)", async () => {
    const run = harness([ARIA_KNOWS], CITED, "happened | Kel and Bram held the ford. [r2]\nfact | A dragon sleeps below. [r9]\nfact | Kel is brave.");
    await run.unfiltered.regenerateCanon(true);
    const canon = run.memory().canon as { cited: CitedCanon; text: string };
    expect(canon.cited.statements).toEqual([{ part: "happened", text: "Kel and Bram held the ford.", cites: [expect.any(String)] }]);
    expect(Object.keys(canon.cited.rows)).toEqual(canon.cited.statements[0].cites);
    expect(run.records).toEqual([expect.objectContaining({ kind: "canon", inputs: canon.cited.statements[0].cites, previousCanon: expect.objectContaining({ cited: CITED }) })]);
    expect(canon.cited.basis).not.toBe("");
  });
});
