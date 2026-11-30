jest.mock("@services/STAPI", () => ({
  showChoicePopup: jest.fn(),
  showTextPopup: jest.fn(),
  registerHostMacro: jest.fn(),
  unregisterHostMacro: jest.fn(),
  getContext: jest.fn(() => ({ chat: [] })),
}));

jest.mock("@memory/heldSecrets", () => {
  const actual = jest.requireActual("@memory/heldSecrets");
  return { ...actual, heldSecrets: jest.fn(actual.heldSecrets), withoutSecretLines: jest.fn(actual.withoutSecretLines), sharedTierView: jest.fn(actual.sharedTierView) };
});

import { parseStoryOrThrow } from "@engine/index";
import { heldSecrets, sharedTierView, withoutSecretLines, type ArcEntry, type EpistemicEntry, type MemoryEntry } from "@memory/index";
import { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";

const CAST: Array<[string, string]> = [["narrator", "Narrator"], ["aria", "Aria"], ["bram", "Bram"]];
const SECRET = /silver key|vault/i;

const story = parseStoryOrThrow({
  id: "canon-memo", title: "Canon Memo", description: "",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }, { id: "b", name: "B", objective: "", type: "anchor" }],
  transitions: [{ from: "a", to: "b", priority: 1, gate: { q: "done", op: "==", v: true } }],
  roster: CAST.map(([id, name]) => ({ id, name })),
});

const row = (id: string, text: string, tier = "facts"): MemoryEntry => ({
  id, tier, text, messageId: 10, createdAt: 10, type: "relationship", importance: 2, expiration: "permanent",
  entities: ["Kel"], confidence: 1, activationTriggers: [], evidence: text, recallCount: 0,
}) as unknown as MemoryEntry;

const HIDING = { id: "h-kel", subject: "Kel", tag: "hiding", hiddenFrom: "Bram", content: "that he carries a silver key to the old vault", messageId: 10, createdAt: 10 } as unknown as EpistemicEntry;
const ARIA_KNOWS = { id: "k-aria", subject: "Aria", tag: "knows", content: "Kel carries a silver key to the old vault", messageId: 10, createdAt: 10 } as unknown as EpistemicEntry;
const ENTRIES = [row("whole", "Kel carries a silver key to the old vault."), row("plain", "Kel and Bram fought side by side at the ford."),
  row("scene", "The company crossed the ford at dawn.", "scene_history")];
const ARCS = [{ id: "arc-ford", text: "the ford", status: "resolved", summary: "Kel showed Aria the silver key to the old vault.\nThey held the ford until the river fell." }] as unknown as ArcEntry[];
const CANON = "WHAT HAS HAPPENED:\nKel and Bram fought side by side at the ford.\nKel keeps a silver key for the old vault on his belt.\nCURRENT STATE:\nThe company rests.";

const held = heldSecrets as jest.MockedFunction<typeof heldSecrets>;
const lines = withoutSecretLines as jest.MockedFunction<typeof withoutSecretLines>;
const tiers = sharedTierView as jest.MockedFunction<typeof sharedTierView>;

function harness(epistemic: EpistemicEntry[]) {
  const context: RunContext = { chatId: "chat-a", storyId: "canon-memo", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (window = null) => mintToken(context, window), check: (token) => tokenMatches(context, token) };
  const hosts = {
    prompt: { setStoryExtensionPrompt: () => undefined, clearStoryExtensionPrompt: () => undefined },
    roster: { getActiveGroup: () => ({ id: "g", members: [], disabled_members: [] }), resolveGroupMemberId: (name: string) => `${name}.png`, chatRows: () => [], systemUserName: "SillyTavern System" },
    chat: { chatRows: () => [], lastMessageText: () => "", chatWindow: () => ({ messages: [] }), chatId: () => "chat-a" },
    injection: { getCharacterNameById: (index: number) => CAST[index]?.[1], readInjectedPromptBlocks: () => [] },
  };
  let state = { boundary: 8, lastMessageId: 12, activeCheckpointId: "a", visitedPath: ["a"], visitedAnchors: ["a"], blackboard: { values: {}, versions: {}, latched: {} } };
  let memory = {
    settings: { enabled: true, epistemicLedgerCapable: true, chapters: {}, injectionDepths: { facts: 4, session_details: 3, short_term: 2, scene_history: 6 }, tierTokenBudgets: { facts: 5000, session_details: 5000, short_term: 5000, scene_history: 5000 } },
    entries: ENTRIES, epistemic, ledger: [], arcs: ARCS, derived: [], conflicts: [], resolvedConflicts: [], pinnedOverflow: 0, wiWrites: {}, wiBook: null,
    canon: { text: CANON, inputHash: "old", updatedAt: "2026-11-30T00:00:00.000Z", stale: false, sources: [] }, chronicle: { eras: [] }, chapters: [],
  } as Record<string, unknown>;
  const coordinator = new MemoryCoordinator({
    hosts, getStory: () => story, getState: () => ({ ...state }), getMemory: () => memory, setMemory: (next: typeof memory) => { memory = next; },
    getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => undefined, enqueueMechanical: () => undefined,
    ownership, model: async () => ({ text: "", finish: "stop" as const }), judge: () => null, persist: async () => undefined, notify: () => undefined,
  } as never);
  const rebuild = () => ({ prose: coordinator.canon.getCanonProse(), canon: coordinator.canon.getCanon(), mirror: coordinator.injector.restingEntries(memory.entries as MemoryEntry[]) });
  return {
    rebuild,
    learn: (next: EpistemicEntry[]) => { memory = { ...memory, epistemic: next }; },
    swapChat: () => { memory = { ...memory, entries: [...ENTRIES], epistemic: [...(memory.epistemic as EpistemicEntry[])], arcs: [...ARCS] }; },
    advance: () => { state = { ...state, boundary: state.boundary + 1 }; },
  };
}

const calls = () => ({ held: held.mock.calls.length, lines: lines.mock.calls.length, tiers: tiers.mock.calls.length });

beforeEach(() => { held.mockClear(); lines.mockClear(); tiers.mockClear(); });

describe("plan 74 E: a snapshot rebuild with unchanged memory reuses the canon and resting-filter work", () => {
  it("repeated rebuilds compute held secrets, resting lines and the resting view once; output is identical and keeps the secret out", () => {
    const run = harness([HIDING, ARIA_KNOWS]);
    const first = run.rebuild();
    const after = calls();
    expect(after.held).toBe(1);
    const again = Array.from({ length: 50 }, () => run.rebuild());
    expect(calls()).toEqual(after);
    again.forEach((view) => expect(view).toEqual(first));
    expect(first.prose).not.toMatch(SECRET);
    expect(first.canon).not.toMatch(SECRET);
    expect(first.prose).toContain("Kel and Bram fought side by side at the ford.");
    expect(first.mirror.map((entry) => entry.id)).toEqual(["plain", "scene"]);
  });

  it("a newly held secret invalidates the memo: the next rebuild recomputes and withholds it", () => {
    const run = harness([ARIA_KNOWS]);
    expect(run.rebuild().prose).toMatch(SECRET);
    const before = calls();
    run.learn([HIDING, ARIA_KNOWS]);
    const closed = run.rebuild();
    expect(calls().held).toBe(before.held + 1);
    expect(closed.prose).not.toMatch(SECRET);
    expect(closed.canon).not.toMatch(SECRET);
    expect(closed.mirror.map((entry) => entry.id)).toEqual(["plain", "scene"]);
  });

  it("new memory objects (another chat's slice) and a boundary move each recompute", () => {
    const run = harness([HIDING, ARIA_KNOWS]);
    run.rebuild();
    const base = calls();
    run.swapChat();
    run.rebuild();
    expect(calls().held).toBe(base.held + 1);
    expect(calls().tiers).toBeGreaterThan(base.tiers);
    run.advance();
    run.rebuild();
    expect(calls().held).toBe(base.held + 2);
  });

  it("measure: 51 rebuilds cost one held-secret pass and one resting view", () => {
    const run = harness([HIDING, ARIA_KNOWS]);
    for (let i = 0; i < 51; i += 1) run.rebuild();
    expect(calls()).toEqual({ held: 1, lines: calls().lines, tiers: 1 });
    expect(calls().lines).toBeLessThanOrEqual(3);
  });
});
