jest.mock("@services/STAPI", () => ({
  showChoicePopup: jest.fn(),
  showTextPopup: jest.fn(),
  registerHostMacro: jest.fn(),
  unregisterHostMacro: jest.fn(),
  getContext: jest.fn(() => ({ chat: [] })),
}));

import { parseStoryOrThrow } from "@engine/index";
import { attributeClaims } from "@extraction/claimLines";
import { readMemoryParts } from "@extraction/readMemory";
import { rosterCharacterId } from "@extraction/sharedRead";
import { parseMemoryLine } from "@memory/parse";
import { resolveHolder } from "@memory/rowAudience";
import { loadCleanText } from "@memory/cleanContract";
import type { EpistemicEntry, MemoryEntry, ParsedMemoryLine } from "@memory/index";
import { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { readMemoryOf } from "./readMemoryPort";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";
import type { MemoryRuntimeState } from "./types";

const CAST: Array<[string, string]> = [["narrator", "Narrator"], ["aria", "Aria"], ["bram", "Bram"], ["cole", "Cole"]];
const NAMES = CAST.map(([, name]) => name);
const story = parseStoryOrThrow({
  id: "secret-claim", title: "Secret Claim", description: "",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }, { id: "b", name: "B", objective: "", type: "anchor" }],
  transitions: [{ from: "a", to: "b", priority: 1, gate: { q: "done", op: "==", v: true } }],
  roster: CAST.map(([id, name]) => ({ id, name })),
});

const HIDING = { id: "h-kel", subject: "Kel", tag: "hiding", hiddenFrom: "Bram", content: "that he carries a silver key to the old vault", messageId: 1, createdAt: 1 } as unknown as EpistemicEntry;
const ARIA_KNOWS = { id: "k-aria", subject: "Aria", tag: "knows", content: "Kel carries a silver key to the old vault", messageId: 1, createdAt: 1 } as unknown as EpistemicEntry;
const SECRET = /silver key|old vault/i;
const PUBLIC = /toll doubled/i;

const window = { from: 6, to: 7, messages: [
  { index: 6, messageId: 6, speaker: "Aria", text: "Kel told me he carries a silver key to the old vault.", isUser: false },
  { index: 7, messageId: 7, speaker: "Cole", text: "The ferryman says the toll doubled overnight.", isUser: false },
] };

const claimLine = (text: string, evidence: string, holder?: string, enforce = false) => {
  const raw = `MEMORY type=claim speaker="Aria" importance=2${holder ? ` character="${holder}"` : ""} entity="Kel" text="${text}" evidence="${evidence}"`;
  const parsed = parseMemoryLine(raw, { clean: true }).entry as ParsedMemoryLine;
  const [attributed] = attributeClaims([parsed], window, story.roster).lines;
  const characterId = enforce ? resolveHolder(story.roster, attributed.characterId) : rosterCharacterId(story.roster, attributed.characterId);
  const { characterId: _drop, ...rest } = attributed;
  return { ...rest, ...(characterId ? { characterId } : {}) };
};

const stored = (id: string, line: ReturnType<typeof claimLine>): MemoryEntry => ({
  id, ...line, messageId: 6, createdAt: 6, confidence: 1, activationTriggers: [], recallCount: 0,
  provenance: { source: "extractor", messageId: 6, boundary: 1, pass: "shared-read", validity: "live" },
}) as unknown as MemoryEntry;

function harness(entries: MemoryEntry[]) {
  const context: RunContext = { chatId: "chat-a", storyId: "secret-claim", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (at = null) => mintToken(context, at), check: (token) => tokenMatches(context, token) };
  const writes = new Map<string, string>();
  const hosts = {
    prompt: { setStoryExtensionPrompt: (key: string, value: string) => { writes.set(key, value); }, clearStoryExtensionPrompt: (key: string) => { writes.delete(key); } },
    roster: { getActiveGroup: () => ({ id: "g", members: NAMES.map((name) => `${name}.png`), disabled_members: [] }), resolveGroupMemberId: (name: string) => `${name}.png`, chatRows: () => [], systemUserName: "SillyTavern System" },
    chat: { chatRows: () => [], lastMessageText: () => "", chatWindow: () => ({ messages: [] }), chatId: () => "chat-a" },
    injection: { getCharacterNameById: (index: number) => CAST[index]?.[1], readInjectedPromptBlocks: () => [] },
  };
  const state = { boundary: 8, lastMessageId: 12, activeCheckpointId: "a", visitedPath: ["a"], visitedAnchors: ["a"], checkpointStartedBoundary: 0, blackboard: { values: {}, versions: {}, latched: {} } };
  let memory = {
    settings: { enabled: true, epistemicLedgerCapable: true, neighbourRead: true, injectionDepths: { facts: 4, session_details: 3, short_term: 2, scene_history: 6 },
      tierTokenBudgets: { facts: 5000, session_details: 5000, short_term: 5000, scene_history: 5000 } },
    entries, epistemic: [HIDING, ARIA_KNOWS], ledger: [], arcs: [], derived: [], conflicts: [], resolvedConflicts: [], pinnedOverflow: 0, wiWrites: {}, wiBook: null, canon: null,
  } as unknown as MemoryRuntimeState;
  const coordinator = new MemoryCoordinator({
    hosts, getStory: () => story, getState: () => state, getMemory: () => memory, setMemory: (next: MemoryRuntimeState) => { memory = next; },
    getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => undefined, enqueueMechanical: () => undefined,
    ownership, judge: () => null, persist: async () => undefined, notify: () => undefined,
  } as never);
  const prompt = () => [...writes.values()].join("\n");
  const draft = (rosterId: string) => { coordinator.injector.onMemberDrafted(CAST.findIndex(([id]) => id === rosterId)); return prompt(); };
  const resting = () => { coordinator.updateInjection(); return prompt(); };
  const neighbours = () => {
    const read = readMemoryOf(() => memory, (rows) => coordinator.injector.restingEntries(rows));
    return readMemoryParts(read, window, [], {}).contract.neighbours?.join("\n") ?? "";
  };
  coordinator.updateInjection();
  return { draft, resting, neighbours };
}

beforeAll(async () => { await loadCleanText(); });

const SECRET_CLAIM = () => claimLine("Kel carries a silver key to the old vault.", "Kel told me he carries a silver key to the old vault.");
const PUBLIC_CLAIM = () => claimLine("the toll doubled overnight.", "The ferryman says the toll doubled overnight.");

describe("v3.0 69: a claim row adds no sink (memory.cleanContract; holder enforcement composes with 66 S3-2 rowAudience)", () => {
  it("parse + attribution store the claim in the session tier as the speaker's words, the holder resolved like any row", () => {
    const secret = SECRET_CLAIM();
    expect(secret).toMatchObject({ tier: "session_details", type: "claim", speaker: "Aria", text: "Aria says: Kel carries a silver key to the old vault." });
    expect(PUBLIC_CLAIM()).toMatchObject({ speaker: "Cole", text: "Cole says: the toll doubled overnight." });
    expect(claimLine("Kel carries a silver key.", "Kel told me", "aria").characterId).toBe("aria");
    expect(claimLine("Kel carries a silver key.", "Kel told me", "Aria").characterId).toBe("aria");
    expect(claimLine("Kel carries a silver key.", "Kel told me", "Mystery").characterId).toBeUndefined();
  });

  it("a claim restating a held secret never reaches the kept-out member, the resting block or the read's neighbours; the knower still gets it", () => {
    const { draft, resting, neighbours } = harness([stored("c-secret", SECRET_CLAIM()), stored("c-public", PUBLIC_CLAIM())]);
    expect(draft("aria")).toMatch(SECRET);
    expect(draft("bram")).not.toMatch(SECRET);
    expect(resting()).not.toMatch(SECRET);
    expect(neighbours()).not.toMatch(SECRET);
    expect(draft("bram")).toMatch(PUBLIC);
  });

  it("missing holder: a public saying reaches every member, the resting block and the neighbours", () => {
    const { draft, resting, neighbours } = harness([stored("c-public", PUBLIC_CLAIM())]);
    for (const member of ["aria", "bram", "cole"]) expect(draft(member)).toMatch(PUBLIC);
    expect(resting()).toMatch(PUBLIC);
    expect(neighbours()).toMatch(PUBLIC);
  });

  it("unknown holder, read without rowAudience: the tag drops and the row is shared, so a secret claim is still held back from the kept-out member", () => {
    const unknown = claimLine("Kel carries a silver key to the old vault.", "Kel told me he carries a silver key to the old vault.", "Mystery");
    const { draft, resting, neighbours } = harness([stored("c-unknown", unknown)]);
    expect(draft("bram")).not.toMatch(SECRET);
    expect(resting()).not.toMatch(SECRET);
    expect(neighbours()).not.toMatch(SECRET);
  });

  it("rowAudience: a claim tagged character=aria reaches Aria alone (members, resting, neighbours)", () => {
    const { draft, resting, neighbours } = harness([stored("c-aria", claimLine("the toll doubled overnight.", "The ferryman says the toll doubled overnight.", "aria", true))]);
    expect(draft("aria")).toMatch(PUBLIC);
    for (const member of ["bram", "cole"]) expect(draft(member)).not.toMatch(PUBLIC);
    expect(resting()).not.toMatch(PUBLIC);
    expect(neighbours()).not.toMatch(PUBLIC);
  });

  it("rowAudience: a claim with a wrong holder (card name of another member) reaches only that holder, never the resting block or the neighbours", () => {
    const { draft, resting, neighbours } = harness([stored("c-wrong", claimLine("the toll doubled overnight.", "The ferryman says the toll doubled overnight.", "Bram", true))]);
    expect(draft("bram")).toMatch(PUBLIC);
    for (const member of ["aria", "cole"]) expect(draft(member)).not.toMatch(PUBLIC);
    expect(resting()).not.toMatch(PUBLIC);
    expect(neighbours()).not.toMatch(PUBLIC);
  });

  it("rowAudience: a claim with an unknown holder is quarantined (no member, resting block or neighbours)", () => {
    const line = claimLine("the toll doubled overnight.", "The ferryman says the toll doubled overnight.", "Mystery", true);
    expect(line.characterId).toBe("?Mystery");
    const { draft, resting, neighbours } = harness([stored("c-unknown", line)]);
    for (const member of ["aria", "bram", "cole"]) expect(draft(member)).not.toMatch(PUBLIC);
    expect(resting()).not.toMatch(PUBLIC);
    expect(neighbours()).not.toMatch(PUBLIC);
  });
});
