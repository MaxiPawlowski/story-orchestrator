jest.mock("@services/STAPI", () => ({
  showChoicePopup: jest.fn(),
  showTextPopup: jest.fn(),
  registerHostMacro: jest.fn(),
  unregisterHostMacro: jest.fn(),
  getContext: jest.fn(() => ({ chat: [] })),
}));

import { parseStoryOrThrow } from "@engine/index";
import { settledEpistemic } from "@memory/hidingTargets";
import { heldSecrets, NARRATOR_KEEPS, shownRows, type EpistemicEntry, type MemoryEntry, type MemoryTier, type ParsedEpistemicSignal } from "@memory/index";
import { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";
import type { MemoryRuntimeState } from "./types";
import { buildSecretGrid } from "./whoKnows";

const CAST: Array<[string, string]> = [["narrator", "Narrator"], ["aria", "Aria"], ["bram", "Bram"], ["cole", "Cole"]];
const NAMES = CAST.map(([, name]) => name);
const storyWith = (omniscient: boolean) => parseStoryOrThrow({
  id: "secret-narrator", title: "Secret Narrator", description: "",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }, { id: "b", name: "B", objective: "", type: "anchor" }],
  transitions: [{ from: "a", to: "b", priority: 1, gate: { q: "done", op: "==", v: true } }],
  roster: CAST.map(([id, name]) => (omniscient && id === "narrator" ? { id, name, view: "omniscient" } : { id, name })),
});

const secret = (tag: "hiding" | "unaware", subject: string, content: string, hiddenFrom?: string): EpistemicEntry =>
  ({ id: `s-${subject}-${tag}`, subject, tag, ...(hiddenFrom ? { hiddenFrom } : {}), content, messageId: 1, createdAt: 1 }) as unknown as EpistemicEntry;
const HIDING = secret("hiding", "Kel", "that he carries a silver key to the old vault", "Bram");
const HIDDEN_FROM_NARRATOR = secret("hiding", "Kel", "that he carries a silver key to the old vault", "Bram and Narrator");
const UNAWARE_NARRATOR = secret("unaware", "Narrator", "Kel carries a silver key to the old vault");
const ARIA_KNOWS = { id: "k-aria", subject: "Aria", tag: "knows", content: "Kel carries a silver key to the old vault", messageId: 1, createdAt: 1 } as unknown as EpistemicEntry;

const NEEDLE = "silver key";
const row = (id: string, text: string, tier: MemoryTier = "session_details"): MemoryEntry => ({
  id, tier, text, messageId: 7, createdAt: 7, type: "relationship", importance: 2, expiration: "permanent", entities: ["Kel"], confidence: 1,
  activationTriggers: [], evidence: text, recallCount: 0,
  provenance: { source: "extractor", messageId: 7, boundary: 1, pass: "shared-read", validity: "live" },
}) as unknown as MemoryEntry;
const ROWS = [row("target", "Kel carries a silver key to the old vault beneath the chapel."), row("fact", "Kel carries a silver key to the old vault.", "facts"),
  row("plain", "Kel and Bram fought side by side at the ford.")];

function harness(epistemic: EpistemicEntry[], omniscient = true) {
  const story = storyWith(omniscient);
  const context: RunContext = { chatId: "chat-a", storyId: "secret-narrator", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (window = null) => mintToken(context, window), check: (token) => tokenMatches(context, token) };
  const writes = new Map<string, string>();
  const hosts = {
    prompt: { setStoryExtensionPrompt: (key: string, value: string) => { writes.set(key, value); }, clearStoryExtensionPrompt: (key: string) => { writes.delete(key); } },
    roster: { getActiveGroup: () => ({ id: "g", members: NAMES.map((name) => `${name}.png`), disabled_members: [] }), resolveGroupMemberId: (name: string) => `${name}.png`, chatRows: () => [], systemUserName: "SillyTavern System" },
    chat: { chatRows: () => [], lastMessageText: () => "", chatWindow: () => ({ messages: [] }), chatId: () => "chat-a" },
    injection: { getCharacterNameById: (index: number) => CAST[index]?.[1], readInjectedPromptBlocks: () => [] },
  };
  const state = { boundary: 8, lastMessageId: 12, activeCheckpointId: "a", visitedPath: ["a"], visitedAnchors: ["a"], checkpointStartedBoundary: 0, blackboard: { values: {}, versions: {}, latched: {} } };
  let memory = {
    settings: { enabled: true, epistemicLedgerCapable: true, injectionDepths: { facts: 4, session_details: 3, short_term: 2, scene_history: 6 },
      tierTokenBudgets: { facts: 5000, session_details: 5000, short_term: 5000, scene_history: 5000 } },
    entries: ROWS, epistemic, ledger: [], arcs: [], derived: [], conflicts: [], resolvedConflicts: [], pinnedOverflow: 0, wiWrites: {}, wiBook: null, canon: null,
  } as unknown as MemoryRuntimeState;
  const coordinator = new MemoryCoordinator({
    hosts, getStory: () => story, getState: () => state, getMemory: () => memory, setMemory: (next: MemoryRuntimeState) => { memory = next; },
    getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => undefined, enqueueMechanical: () => undefined,
    ownership, judge: () => null, persist: async () => undefined, notify: () => undefined,
  } as never);
  coordinator.updateInjection();
  const prompt = () => [...writes.values()].join("\n");
  const draft = (rosterId: string) => { coordinator.injector.onMemberDrafted(CAST.findIndex(([id]) => id === rosterId)); return prompt(); };
  const resting = () => ({
    rest: prompt(),
    blocks: Object.values(coordinator.injector.blocks()).join("\n"),
    restingEntries: coordinator.injector.restingEntries(memory.entries).map((entry) => entry.text).join("\n"),
    canon: coordinator.canon.getCanonProse(),
    memoryTab: shownRows(coordinator.injector.sharedRows(memory.entries), coordinator.injector.restingFilter()).map((entry) => entry.text).join("\n"),
  });
  return { coordinator, draft, resting, story };
}

describe("plan 95: the omniscient narrator knows the held secrets", () => {
  it("a row restating a [hiding] secret reaches the drafted narrator; the hidden-from member and a bystander stay out; a knower keeps it", () => {
    const h = harness([HIDING, ARIA_KNOWS]);
    expect(h.draft("narrator")).toContain(NEEDLE);
    expect(h.draft("bram")).not.toContain(NEEDLE);
    expect(h.draft("cole")).not.toContain(NEEDLE);
    expect(h.draft("aria")).toContain(NEEDLE);
  });

  it("resting and shared views gain nothing: rest prompt, shared blocks, resting entries, canon and the Memory tab still withhold it", () => {
    const h = harness([HIDING, ARIA_KNOWS]);
    const views = h.resting();
    expect(h.draft("narrator")).toContain(NEEDLE);
    expect(Object.entries(views).filter(([, text]) => text.includes(NEEDLE)).map(([view]) => view)).toEqual([]);
    expect(views.restingEntries).toContain("fought side by side");
  });

  it("a secret hidden from the narrator by name, or one it is [unaware] of, stays kept from it", () => {
    expect(harness([HIDDEN_FROM_NARRATOR]).draft("narrator")).not.toContain(NEEDLE);
    expect(harness([UNAWARE_NARRATOR]).draft("narrator")).not.toContain(NEEDLE);
  });

  it("negative control: a narrator member without the omniscient view is still kept out (default deny)", () => {
    expect(harness([HIDING], false).draft("narrator")).not.toContain(NEEDLE);
  });

  it("the narrator's private block carries the keep-it rule only while it holds a secret kept from others", () => {
    const h = harness([HIDING, ARIA_KNOWS]);
    expect(Object.values(h.resting()).join("\n")).not.toContain(NARRATOR_KEEPS);
    const narrated = h.draft("narrator");
    expect(narrated).toContain(`${NARRATOR_KEEPS} Bram: use it, but never reveal it in narration in front of them.`);
    for (const id of ["aria", "bram", "cole"]) expect(h.draft(id)).not.toContain(NARRATOR_KEEPS);
    expect(harness([]).draft("narrator")).not.toContain(NARRATOR_KEEPS);
    expect(harness([HIDDEN_FROM_NARRATOR]).draft("narrator")).not.toContain(NARRATOR_KEEPS);
    expect(harness([HIDING], false).draft("narrator")).not.toContain(NARRATOR_KEEPS);
  });

  it("who-knows-what shows the narrator as knows, the hidden-from member as kept-out, a bystander as not-told", () => {
    const inputs = harness([HIDING]).coordinator.injector.secretGridInputs();
    expect(inputs).not.toBeNull();
    const grid = buildSecretGrid(inputs!.secrets, inputs!.knowledge, inputs!.members);
    expect(grid.rows[0]?.cells).toMatchObject({ narrator: "knows", bram: "kept-out", cole: "not-told" });
  });

  it("heldSecrets: omniscient names join the knowers of a [hiding] secret unless the secret names them", () => {
    const [held] = heldSecrets([HIDING], NAMES, [], [["Narrator", "narrator"]]);
    expect([...held.knowers]).toEqual(expect.arrayContaining(["narrator", "kel"]));
    expect(held.hiddenFrom).toEqual(["Bram"]);
    const [named] = heldSecrets([HIDDEN_FROM_NARRATOR], NAMES, [], [["Narrator", "narrator"]]);
    expect(named.knowers.has("narrator")).toBe(false);
    expect(heldSecrets([HIDING], NAMES)[0].knowers.has("narrator")).toBe(false);
  });

  it("settling a [hiding] 'everyone' never names the omniscient narrator as a target", () => {
    const signals: ParsedEpistemicSignal[] = [{ tag: "hiding", subject: "Aria", hiddenFrom: "everyone", content: "that she carries a silver key to the old vault" }];
    const settled = settledEpistemic(signals, "Player", ["Narrator", "Aria", "Bram"], [], false, null, ["Narrator", "narrator"]);
    expect(settled[0]?.hiddenFrom).toBe("Bram, Player");
    expect(settledEpistemic(signals, "Player", ["Narrator", "Aria", "Bram"], [], false, null)[0]?.hiddenFrom).toBe("Narrator, Bram, Player");
  });
});
