jest.mock("@services/STAPI", () => ({
  showChoicePopup: jest.fn(),
  showTextPopup: jest.fn(),
  registerHostMacro: jest.fn(),
  unregisterHostMacro: jest.fn(),
  getContext: jest.fn(() => ({ chat: [] })),
}));

import { parseStoryOrThrow } from "@engine/index";
import { dropByMessageId, editEntryText } from "@memory/stores";
import { audienceRows, MEMORY_TIERS, shownRows, storedHolders, type EpistemicEntry, type MemoryEntry, type MemoryTier } from "@memory/index";
import { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";
import type { MemoryRuntimeState } from "./types";

const CAST: Array<[string, string]> = [["narrator", "Narrator"], ["aria", "Aria"], ["bram", "Bram"], ["cole", "Cole"]];
const NAMES = CAST.map(([, name]) => name);
const story = parseStoryOrThrow({
  id: "secret-audience", title: "Secret Audience", description: "",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }, { id: "b", name: "B", objective: "", type: "anchor" }],
  transitions: [{ from: "a", to: "b", priority: 1, gate: { q: "done", op: "==", v: true } }],
  roster: CAST.map(([id, name]) => ({ id, name })),
});

const HIDING = { id: "h-kel", subject: "Kel", tag: "hiding", hiddenFrom: "Bram", content: "that he carries a silver key to the old vault", messageId: 1, createdAt: 1 } as unknown as EpistemicEntry;
const ARIA_KNOWS = { id: "k-aria", subject: "Aria", tag: "knows", content: "Kel carries a silver key to the old vault", messageId: 1, createdAt: 1 } as unknown as EpistemicEntry;

const row = (id: string, text: string, tier: MemoryTier, characterId?: string): MemoryEntry => ({
  id, tier, text, messageId: 7, createdAt: 7, type: "relationship", importance: 2, expiration: "permanent", entities: ["Kel"], confidence: 1,
  activationTriggers: [], evidence: text, recallCount: 0, ...(characterId ? { characterId } : {}),
  provenance: { source: "extractor", messageId: 7, boundary: 1, pass: "shared-read", validity: "live" },
}) as unknown as MemoryEntry;

const PLAIN = "Kel and Bram fought side by side at the ford.";

function mirrorBook() {
  const book = new Map<string, { content: string; disable: boolean }>();
  const host = {
    ensureLorebook: async (name: string) => ({ name, created: book.size === 0 }),
    loadLorebook: async () => ({ entries: Object.fromEntries([...book].map(([comment, entry], uid) => [uid, { uid, comment, content: entry.content, disable: entry.disable }])) }),
    upsertWIEntry: async (_book: string, comment: string, content: string) => { const had = book.has(comment); book.set(comment, { content, disable: false }); return had ? "updated" : "created"; },
    disableWIEntry: async (_book: string, comments: string | string[]) => { [comments].flat().forEach((comment) => { const entry = book.get(comment); if (entry) entry.disable = true; }); return { ok: true, changed: true }; },
    bindChatLorebook: () => "bound",
    currentChatOwner: () => null,
  };
  const live = () => [...book].filter(([comment, entry]) => comment.startsWith("so_") && !entry.disable).map(([, entry]) => entry.content).join("\n");
  return { host, live };
}

function harness(entries: MemoryEntry[], epistemic: EpistemicEntry[], rowAudience = true) {
  const context: RunContext = { chatId: "chat-a", storyId: "secret-audience", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (window = null) => mintToken(context, window), check: (token) => tokenMatches(context, token) };
  const writes = new Map<string, string>();
  const mirror = mirrorBook();
  const hosts = {
    prompt: { setStoryExtensionPrompt: (key: string, value: string) => { writes.set(key, value); }, clearStoryExtensionPrompt: (key: string) => { writes.delete(key); } },
    roster: { getActiveGroup: () => ({ id: "g", members: NAMES.map((name) => `${name}.png`), disabled_members: [] }), resolveGroupMemberId: (name: string) => `${name}.png`, chatRows: () => [], systemUserName: "SillyTavern System" },
    chat: { chatRows: () => [], lastMessageText: () => "", chatWindow: () => ({ messages: [] }), chatId: () => "chat-a" },
    injection: { getCharacterNameById: (index: number) => CAST[index]?.[1], readInjectedPromptBlocks: () => [] },
    mirror: mirror.host,
  };
  const state = { boundary: 8, lastMessageId: 12, activeCheckpointId: "a", visitedPath: ["a"], visitedAnchors: ["a"], checkpointStartedBoundary: 0, blackboard: { values: {}, versions: {}, latched: {} } };
  let memory = {
    settings: { enabled: true, epistemicLedgerCapable: true, rowAudience, injectionDepths: { facts: 4, session_details: 3, short_term: 2, scene_history: 6 },
      tierTokenBudgets: { facts: 5000, session_details: 5000, short_term: 5000, scene_history: 5000 } },
    entries, epistemic, ledger: [], arcs: [], derived: [], conflicts: [], resolvedConflicts: [], pinnedOverflow: 0, wiWrites: {}, wiBook: null, canon: null,
  } as unknown as MemoryRuntimeState;
  const coordinator = new MemoryCoordinator({
    hosts, getStory: () => story, getState: () => state, getMemory: () => memory, setMemory: (next: MemoryRuntimeState) => { memory = next; },
    getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => undefined, enqueueMechanical: () => undefined,
    ownership, judge: () => null, persist: async () => undefined, notify: () => undefined,
  } as never);
  const prompt = () => [...writes.values()].join("\n");
  const draft = (rosterId: string) => { coordinator.injector.onMemberDrafted(CAST.findIndex(([id]) => id === rosterId)); return prompt(); };
  return { coordinator, prompt, draft, mirror, memory: () => memory };
}

interface Case { tier: MemoryTier; holder: string; held: boolean; edited: boolean; switched: boolean }

const HOLDERS = ["aria", "bram", "Cole", "Zed"];
const CASES: Case[] = MEMORY_TIERS.flatMap((tier) => HOLDERS.flatMap((holder) => [false, true].flatMap((held) => [false, true].flatMap((edited) =>
  [false, true].map((switched) => ({ tier, holder, held, edited, switched }))))));

async function runCase(spec: Case, index: number) {
  const marker = `Zorblat${index}`;
  const stored = storedHolders(story.roster, true).fact(spec.holder);
  const owner = CAST.find(([id]) => id === stored)?.[0] ?? null;
  const target = row("target", `${marker} glows beneath the chapel stones near Kel.`, spec.tier, stored);
  const h = harness([target, row("plain", PLAIN, spec.tier)], spec.held ? [HIDING, ARIA_KNOWS] : []);
  if (spec.edited) {
    const edited = editEntryText({ ...h.memory() } as never, "target", `${marker} still glows beneath the chapel stones near Kel.`, "t", 8) as unknown as Partial<MemoryRuntimeState>;
    Object.assign(h.memory(), { entries: edited.entries });
  }
  h.coordinator.updateInjection();
  const others = CAST.map(([id]) => id).filter((id) => id !== owner);
  const sinks: Record<string, string> = {
    rest: h.prompt(),
    blocks: Object.values(h.coordinator.injector.blocks()).join("\n"),
    restingEntries: h.coordinator.injector.restingEntries(h.memory().entries).map((entry) => entry.text).join("\n"),
    readFacts: h.coordinator.getFacts().map((fact) => fact.text).join("\n"),
    canon: [h.coordinator.canon.getCanonProse(), ...((h.coordinator.canon as unknown as { canonFacts: (m: MemoryRuntimeState) => Array<{ text: string }> }).canonFacts(h.memory()).map((entry) => entry.text))].join("\n"),
    memoryTab: shownRows(h.coordinator.injector.sharedRows(h.memory().entries), h.coordinator.injector.restingFilter()).map((entry) => entry.text).join("\n"),
  };
  const order = spec.switched ? [...(owner ? [owner] : []), ...others] : [...others, ...(owner ? [owner] : [])];
  let holderSaw = false;
  for (const id of order) {
    const text = h.draft(id);
    if (id === owner) holderSaw = text.includes(marker);
    else sinks[`member:${id}`] = text;
  }
  await h.coordinator.syncWorldInfo();
  sinks.mirror = h.mirror.live();
  const unauthorized = Object.entries(sinks).filter(([, text]) => text.includes(marker)).map(([sink]) => sink);
  const plainShared = ["rest", "restingEntries", "memoryTab", "mirror", "blocks"].every((sink) => sinks[sink].includes("fought side by side"));
  return { unauthorized, holderSaw, owner, plainShared };
}

describe("v3.0 66 S3-2: audience is a row property in every tier (memory.rowAudience)", () => {
  it(`${CASES.length} generated cases (tier x holder correct/other/name/unknown x held list x edit x draft switch): 0 unauthorized appearances, every holder sees its row`, async () => {
    expect(CASES.length).toBeGreaterThanOrEqual(100);
    const results = [];
    for (const [index, spec] of CASES.entries()) results.push({ spec, ...(await runCase(spec, index)) });
    const leaks = results.filter((result) => result.unauthorized.length).map((result) => ({ ...result.spec, sinks: result.unauthorized }));
    expect(leaks).toEqual([]);
    const resolved = results.filter((result) => result.owner);
    expect(resolved.length).toBe(CASES.length * 3 / 4);
    expect(resolved.filter((result) => !result.holderSaw).map((result) => result.spec)).toEqual([]);
    expect(results.every((result) => result.plainShared)).toBe(true);
  });

  it("an unknown tag is quarantined: no member, not even a namesake of the raw tag, gets the row", async () => {
    const h = harness([row("target", "Zorblat glows beneath the chapel stones.", "session_details", "?Zed")], []);
    h.coordinator.updateInjection();
    for (const [id] of CAST) expect(h.draft(id)).not.toContain("Zorblat");
    expect(h.memory().entries[0].characterId).toBe("?Zed");
  });

  it("negative control: with the setting off a tagged session row reaches the shared prompt and the other members (the old hole)", async () => {
    const h = harness([row("target", "Zorblat glows beneath the chapel stones.", "session_details", "aria"), row("plain", PLAIN, "session_details")], [], false);
    h.coordinator.updateInjection();
    expect(h.prompt()).toContain("Zorblat");
    expect(h.draft("bram")).toContain("Zorblat");
    expect(h.coordinator.injector.restingEntries(h.memory().entries).map((entry) => entry.id)).toContain("target");
  });

  it("negative control: with the setting off a tagged facts row is still kept from other speakers (the facts-only rule)", async () => {
    const h = harness([row("target", "Zorblat glows beneath the chapel stones.", "facts", "aria")], [], false);
    h.coordinator.updateInjection();
    expect(h.draft("bram")).not.toContain("Zorblat");
    expect(h.draft("aria")).toContain("Zorblat");
  });
});

describe("v3.0 66 S3-2: holders written by a read", () => {
  it("on: a FACT name resolves to the roster id, an unknown name is kept as an unresolved holder; a MEMORY line keeps the cast holder", () => {
    const holders = storedHolders(story.roster, true);
    expect(holders.fact("Aria")).toBe("aria");
    expect(holders.fact(" cole ")).toBe("cole");
    expect(holders.fact("Zed")).toBe("?Zed");
    expect(holders.fact(undefined)).toBeUndefined();
    expect(holders.line("?Zed")).toBe("?Zed");
    expect(holders.line("aria")).toBe("aria");
  });

  it("off: the shipped behaviour (a FACT keeps the raw tag, an unknown MEMORY tag is dropped so the row is shared)", () => {
    const holders = storedHolders(story.roster, false);
    expect(holders.fact("Aria")).toBe("Aria");
    expect(holders.line("?Zed")).toBeUndefined();
    expect(holders.line("aria")).toBe("aria");
  });
});

describe("v3.0 66 S3-2: rollback is unaffected (audience is a view over the stored rows)", () => {
  it("rollback then view equals the view of the replayed store, for every member and at rest", () => {
    const at = (id: string, tier: MemoryTier, holder: string | undefined, messageId: number) => ({ ...row(id, `${id} text about Kel.`, tier, holder), messageId,
      provenance: { source: "extractor", messageId, boundary: messageId, pass: "shared-read", validity: "live" } }) as unknown as MemoryEntry;
    const early = [at("a", "facts", "aria", 3), at("b", "session_details", undefined, 3), at("c", "short_term", "?Zed", 4)];
    const late = [at("d", "session_details", "bram", 9), at("e", "facts", undefined, 9)];
    const rolled = dropByMessageId({ entries: [...early, ...late], excluded: [], writeLog: [] }, 9).entries;
    for (const member of [null, "aria", "bram", "cole"]) {
      expect(audienceRows(rolled, member).map((entry) => entry.id)).toEqual(audienceRows(early, member).map((entry) => entry.id));
    }
  });
});
