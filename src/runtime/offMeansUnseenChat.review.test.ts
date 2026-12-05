jest.mock("@services/STAPI", () => ({
  showChoicePopup: jest.fn(), showTextPopup: jest.fn(), registerHostMacro: jest.fn(), unregisterHostMacro: jest.fn(),
  settingsAreLoaded: () => true, settingsReady: async () => {}, isHostGenerating: () => false,
  getContext: jest.fn(() => ({ chat: [], extensionSettings: {} })),
}));
jest.mock("./settingsStore", () => ({ getGlobalSettings: () => jest.requireActual("./settingsModel").sanitizeGlobalSettings({ memory: { promises: true } }) }));
jest.mock("@extraction/index", () => ({ ...jest.requireActual("@extraction/index"), getChatWindow: () => ({ from: 0, to: 0, messages: [] }) }));

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { STORY_FEATURE_IDS, type StoryFeatureId } from "@engine/featurePolicy";
import { parseStoryOrThrow, StoryEngine, type BoundaryResult, type EngineState, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { deriveLife } from "@engine/life/derive";
import { privateLifeLines } from "@engine/life/lines";
import { EPISTEMIC_INJECTION_KEY } from "@constants/defaults";
import { windowOf } from "@extraction/chatRows";
import type { SharedReadAudit } from "@extraction/index";
import { loadInnerRender, playerRows, PUT_OFF_LABEL, type ArcEntry, type EpistemicEntry, type InnerBeat, type LedgerEntry, type MemoryEntry } from "@memory/index";
import { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { previouslySummary, storySoFar } from "./chapterKit";
import { loadChapterKit, type ChapterHost, type ChapterPort } from "./chapterPort";
import { chapterSettings } from "./chapters";
import { applyGlobalSettings } from "./extras";
import { featureSettings, resolveFeatures } from "./featureResolve";
import type { InjectorHosts } from "./hostPorts";
import { createInnerBeatHost, type InnerBeatHostDeps } from "./innerBeatHost";
import { MemoryInjector } from "./memoryInjector";
import { createPromisePort, installPromisePortImpl } from "./promisePort";
import { PROMISE_PORT_IMPL } from "./promisePortImpl";
import { promisesSlice } from "./promiseSnapshot";
import { createPatternsPort, loadPatternsKit, patternRecapLines, patternSlices } from "./patternsPort";
import type { EffectRef } from "./recapPort";
import { createRumorPort, rumorAuthorSlice } from "./rumorPort";
import { scanningPromptHost } from "./scanMemory";
import { sanitizeGlobalSettings, type GlobalSettings } from "./settingsModel";
import { chapterParts, shownMemory, type SnapshotSources } from "./snapshotBuilder";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";
import type { LoadedStory, MemoryRuntimeState, RuntimeExtras } from "./types";

installPromisePortImpl(PROMISE_PORT_IMPL);
beforeAll(async () => { await loadInnerRender(); });

const install = (): GlobalSettings => sanitizeGlobalSettings({ memory: { promises: true } });
const effective = (story: NormalizedStory | null, id: StoryFeatureId, off: boolean): GlobalSettings =>
  featureSettings(install(), resolveFeatures(install(), story, off ? { [id]: "off" } : {}));
const extrasFor = (story: NormalizedStory | null, id: StoryFeatureId, off: boolean, memory: Partial<MemoryRuntimeState> = {}): RuntimeExtras =>
  applyGlobalSettings({ memory, extraction: {}, talk: {}, stagecraft: {}, ui: { authorView: true }, pacing: {} } as unknown as RuntimeExtras, effective(story, id, off),
    { authorView: true, shapeOverride: null, talkEnabled: null });

const ARMS = [false, true] as const;
const MARK = /Quorvex/;

const OUT_OF_SCOPE: Partial<Record<StoryFeatureId, string>> = {
  reading: "the read writes slices, it shows none: its stored deltas live on the blackboard, which every switch leaves visible by design",
  continuity: "the warden note is not stored memory; it lapses after one reply and has its own accept-mode tests",
  agency: "agency notes are steering, not a stored memory slice",
  pacing: "pacing hints are computed per turn from tension; no stored slice",
  thinking: "reply thinking budget; no stored slice",
  speakers: "speaker direction; no stored slice",
  voices: "talk chain; no stored slice",
  delivery: "per-turn wording notes computed from the visible chat; no stored slice",
  polish: "shadow polish never changes a prompt",
  cues: "cue offers are computed per turn; their own switch tests cover them",
  witness: "no prompt or player consumer exists yet (38 H4: excluded until one does)",
  echoes: "echo schedules are authored story state on the blackboard; the cue door is covered by cues",
  skip: "skip-ahead stores no slice (offMeansUnseen.test.ts covers the off card)",
  questResolutions: "quest state is authored story state on the blackboard, not memory",
  storyRecord: "author-only record; not a prompt or player memory surface",
  situations: "authored stakes compiled to qualities; not memory",
  situationPressures: "authored pressure; not memory",
  checkPush: "dice push; no stored memory slice",
  checkPending: "dice pending; no stored memory slice",
  meanwhile: "meanwhile proposals land through agendas, covered there",
  living: "director graph ops are story structure, not memory",
  branching: "branch stubs are story structure, not memory",
  prefetch: "prefetch caches drafts; nothing reaches a prompt until applied",
  curator: "curator ops write the story's own lorebooks, author-visible by design",
  lateLore: "a placement change of the story's lore, not a stored slice",
  illustrations: "pictures; not memory",
  sprites: "stage sprites; not memory",
  poses: "pose library; not memory",
  cardState: "card overlay of blackboard values; not memory",
};

const COVERED: StoryFeatureId[] = ["memory", "chapters", "inner", "promises", "deferrals", "rumors", "agendas", "patterns", "memoryLore"];

describe("v3.0 38 H4: every chat-overridable feature is classified", () => {
  it("each feature id from the policy is either covered by an off-means-unseen case or out of scope with a reason, never both", () => {
    for (const id of STORY_FEATURE_IDS) {
      const covered = COVERED.includes(id);
      const reason = OUT_OF_SCOPE[id];
      expect({ id, classified: covered !== Boolean(reason) }).toEqual({ id, classified: true });
    }
    expect(Object.keys(OUT_OF_SCOPE).filter((id) => !STORY_FEATURE_IDS.includes(id as StoryFeatureId))).toEqual([]);
  });

  it("each covered feature really resolves off for this chat while the install keeps it on", () => {
    for (const id of COVERED) {
      const on = resolveFeatures(install(), null, {})[id];
      const off = resolveFeatures(install(), null, { [id]: "off" })[id];
      expect({ id, on: on.enabled, off: off.enabled, source: off.source }).toEqual({ id, on: true, off: false, source: "chat" });
    }
  });
});

const CAST: Array<[string, string]> = [["narrator", "Narrator"], ["aria", "Aria"], ["bram", "Bram"]];
const NAMES = CAST.map(([, name]) => name);
const memoryStory = parseStoryOrThrow({
  id: "off-unseen", title: "Off Unseen", description: "",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }],
  transitions: [],
  roster: CAST.map(([id, name]) => ({ id, name })),
});

const row = (id: string, text: string, tier: MemoryEntry["tier"], characterId?: string): MemoryEntry => ({
  id, tier, text, messageId: 7, createdAt: 7, type: "relationship", importance: 3, expiration: "permanent", entities: ["Bram"], confidence: 1,
  activationTriggers: [], evidence: text, recallCount: 0, ...(characterId ? { characterId } : {}),
  provenance: { source: "extractor", messageId: 7, boundary: 1, pass: "shared-read", validity: "live" },
}) as unknown as MemoryEntry;

const LEDGER: LedgerEntry = { id: "l1", entity: "Bram", entityType: "character", field: "carried_items", value: "the Quorvex lantern", createdAt: 1, messageId: 7,
  provenance: { source: "extractor", messageId: 7, boundary: 1, pass: "ledger", validity: "live" } } as unknown as LedgerEntry;
const KNOWS: EpistemicEntry = { id: "k1", subject: "Aria", tag: "knows", content: "Bram hid the Quorvex lantern in the well", messageId: 7, createdAt: 7,
  provenance: { source: "extractor", messageId: 7, boundary: 1, pass: "epistemic", validity: "live" } } as unknown as EpistemicEntry;
const ARC: ArcEntry = { id: "arc1", text: "Who stole the Quorvex lantern", status: "open", entities: [], openedAt: 1 };

function mirrorBook() {
  const book = new Map<string, { content: string; disable: boolean }>();
  const host = {
    ensureLorebook: async (name: string) => ({ name, created: book.size === 0 }),
    loadLorebook: async () => ({ entries: Object.fromEntries([...book].map(([comment, entry], uid) => [uid, { uid, comment, content: entry.content, disable: entry.disable }])) }),
    upsertWIEntry: async (_book: string, comment: string, content: string) => { const had = book.has(comment); book.set(comment, { content, disable: false }); return had ? "updated" : "created"; },
    disableWIEntry: async (_book: string, comments: string | string[]) => { [comments].flat().forEach((comment) => { const entry = book.get(comment); if (entry) entry.disable = true; }); return { ok: true, changed: true }; },
    bindChatLorebook: () => "bound", currentChatOwner: () => null,
  };
  const live = () => [...book].filter(([, entry]) => !entry.disable).map(([, entry]) => entry.content).join("\n");
  return { host, live };
}

function memoryHarness(off: boolean) {
  const context: RunContext = { chatId: "chat-o", storyId: "off-unseen", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (window = null) => mintToken(context, window), check: (token) => tokenMatches(context, token) };
  const writes = new Map<string, string>();
  const mirror = mirrorBook();
  const hosts = {
    prompt: { setStoryExtensionPrompt: (key: string, value: string) => { writes.set(key, value); }, clearStoryExtensionPrompt: (key: string) => { writes.delete(key); } },
    roster: { getActiveGroup: () => ({ id: "g", members: NAMES.map((name) => `${name}.png`), disabled_members: [] }), resolveGroupMemberId: (name: string) => `${name}.png`, chatRows: () => [], systemUserName: "SillyTavern System" },
    chat: { chatRows: () => [], lastMessageText: () => "", chatWindow: () => ({ messages: [] }), chatId: () => "chat-o" },
    injection: { getCharacterNameById: (index: number) => CAST[index]?.[1], readInjectedPromptBlocks: () => [] },
    mirror: mirror.host,
  };
  const state = { boundary: 8, lastMessageId: 12, activeCheckpointId: "a", visitedPath: ["a"], visitedAnchors: ["a"], checkpointStartedBoundary: 0, blackboard: { values: {}, versions: {}, latched: {} } };
  const extras = extrasFor(memoryStory, "memory", off, {
    entries: [row("f", "Bram swore the Quorvex oath at the ford.", "facts"), row("s", "The Quorvex lantern flickers in the well.", "session_details"), row("p", "Bram keeps a Quorvex coin.", "facts", "bram")],
    epistemic: [KNOWS], ledger: [LEDGER], arcs: [ARC], derived: [], conflicts: [], resolvedConflicts: [], pinnedOverflow: 0, wiWrites: {}, wiBook: null, canon: null,
  } as Partial<MemoryRuntimeState>);
  let memory = extras.memory as MemoryRuntimeState;
  const coordinator = new MemoryCoordinator({
    hosts, getStory: () => memoryStory, getState: () => state, getMemory: () => memory, setMemory: (next: MemoryRuntimeState) => { memory = next; },
    getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => undefined, enqueueMechanical: () => undefined,
    ownership, judge: () => null, persist: async () => undefined, notify: () => undefined,
  } as never);
  const prompt = () => [...writes.values()].join("\n");
  const draft = (rosterId: string) => { coordinator.injector.onMemberDrafted(CAST.findIndex(([id]) => id === rosterId)); return prompt(); };
  return { coordinator, prompt, draft, mirror, memory: () => memory };
}

describe("v3.0 38 H4: memory off for this chat", () => {
  it("removes every stored row, ledger value, knowledge row and thread from every prompt, the mirror and the player's Memory tab", async () => {
    const seen = async (off: boolean) => {
      const h = memoryHarness(off);
      h.coordinator.updateInjection();
      const sinks: Record<string, string> = {
        rest: h.prompt(),
        blocks: Object.values(h.coordinator.injector.blocks()).join("\n"),
        ledger: h.coordinator.getLedgerBlock(),
        readFacts: h.coordinator.getFacts().map((fact) => fact.text).join("\n"),
        memoryTab: shownMemory(h.memory(), playerRows(h.memory().entries, (rows) => h.coordinator.injector.sharedRows(rows), h.coordinator.injector.restingFilter())).map((entry) => entry.text).join("\n"),
        aria: h.draft("aria"),
        bram: h.draft("bram"),
      };
      await h.coordinator.syncWorldInfo();
      sinks.mirror = h.mirror.live();
      return Object.entries(sinks).filter(([, text]) => MARK.test(text)).map(([sink]) => sink);
    };
    expect(await seen(false)).toEqual(["rest", "blocks", "ledger", "readFacts", "memoryTab", "aria", "bram", "mirror"]);
    expect(await seen(true)).toEqual([]);
  });
});

describe("v3.0 38 H4: chapters off for this chat", () => {
  it("leaves no story-so-far block or macro text and no 'Previously' recap, though the chapter records stay stored", () => {
    const story = { id: "s", title: "S", roster: [], chapters: [], memory: { story_so_far: "macro" } } as unknown as NormalizedStory;
    const state = { activeCheckpointId: "c1", lastMessageId: 6, checkpointStartedBoundary: 0, boundary: 3, visitedPath: ["c1"] };
    const records = [{ id: "ch1", playerTitle: "The well", title: "The well", summary: "Bram lowered the Quorvex lantern into the well.", short: "Quorvex lantern lowered", sealedAt: 2, consequences: [], people: [], open: [] }];
    const shown = (off: boolean) => {
      const settings = extrasFor(story, "chapters", off).memory.settings;
      const host = {
        memory: () => ({ arcs: [ARC], derived: [], entries: [], chapters: records, settings }),
        deps: { getStory: () => story, getState: () => state }, coordinator: { injector: { restingFilter: () => (text: string) => text } },
      } as unknown as ChapterHost;
      return { macro: storySoFar(host), previously: previouslySummary({ host, records: () => records } as unknown as ChapterPort), recap: chapterSettings(settings.chapters).recap };
    };
    expect(shown(false)).toEqual({ macro: expect.stringMatching(MARK), previously: expect.stringMatching(MARK), recap: true });
    expect(shown(true)).toEqual({ macro: "", previously: "", recap: false });
  });

  it("hides the player's already-sealed chapter list (owner 2026-12-05), while the records stay stored", async () => {
    await loadChapterKit();
    const story = { id: "s", title: "S", roster: [], chapters: [] } as unknown as NormalizedStory;
    const state = { activeCheckpointId: "c1", lastMessageId: 6, checkpointStartedBoundary: 0, boundary: 3, visitedPath: ["c1"] } as unknown as EngineState;
    const records = [{ id: "ch1", chapterId: "c1", playerTitle: "The Quorvex well", title: "The well", summary: "Bram lowered the lantern.", short: "Quorvex lantern lowered",
      sealedAt: 2, status: "sealed", consequences: [], people: [], open: [] }];
    const list = (off: boolean) => {
      const settings = extrasFor(story, "chapters", off).memory.settings;
      const sources = { extras: { memory: { arcs: [], derived: [], entries: [], chapters: records, settings } }, openThreads: [], promptBlocks: { own: [] }, chat: [],
        resting: (text: string) => text } as unknown as SnapshotSources;
      const parts = chapterParts(sources, story, state);
      return JSON.stringify([parts.chapterLines, parts.chapters.records]);
    };
    expect(list(false)).toMatch(MARK);
    expect(list(true)).not.toMatch(MARK);
    expect(records).toHaveLength(1);
  });
});

describe("v3.0 38 H4: inner beat off for this chat", () => {
  it("a stored fresh beat never reaches the drafted member", () => {
    const rows = [{ name: "Kael", mes: "Give it back." }, { name: "Max", mes: "No.", is_user: true }, { name: "Lyra", mes: "Enough." }, { name: "Max", mes: "Well?", is_user: true }];
    const beat: InnerBeat = { chatId: "chat-a", memberId: "kael", basedOnMessageId: 3, checkpointId: "cp1", beat: "Hide the Quorvex map.", at: "t" };
    const beatFor = (off: boolean) => {
      const extras = extrasFor(null, "inner", off);
      return createInnerBeatHost({
        getStory: () => ({ roster: [{ id: "kael", name: "Kael" }], requirements: { personas: ["Max"] } }),
        getState: () => ({ activeCheckpointId: "cp1", checkpointStartedMessageId: -1 }), chatId: () => "chat-a", chatRows: () => rows,
        getBeats: () => [beat], setBeats: () => {}, journal: jest.fn(), model: jest.fn(), enabled: () => extras.memory.settings.innerBeat === true,
        harvest: () => extras.memory.settings.harvestReasoning === true, personas: () => ["Max"], memberName: () => "Kael", group: () => true,
        enabledIds: () => ["kael"], fanOut: () => "lead", ownership: { mint: () => ({}), check: () => false },
      } as unknown as InnerBeatHostDeps).beatFor("kael");
    };
    expect(beatFor(false)).toMatch(MARK);
    expect(beatFor(true)).toBe("");
  });
});

const lifeStory = parseStoryOrThrow(JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/character-life.story.json"), "utf8")));
const PROMISE = "Arin, I promise I'll guard the Quorvex lantern for you.";

describe("v3.0 38 H4: promises off for this chat", () => {
  it("a stored open promise reaches neither the promisee's block, the next read, the director hooks nor the player's list", () => {
    const chat = [
      { name: "Arin", mes: "Will you help me?", is_user: false, is_system: false, extra: {} },
      { name: "Rin", mes: PROMISE, is_user: true, is_system: false, extra: {} },
      { name: "Arin", mes: "Thank you.", is_user: false, is_system: false, extra: {} },
      { name: "Rin", mes: "The Quorvex lantern and that well are close now.", is_user: true, is_system: false, extra: {} },
    ];
    const onExtras = extrasFor(lifeStory, "promises", false, { entries: [], epistemic: [], ledger: [], arcs: [], derived: [], pinnedOverflow: 0 } as Partial<MemoryRuntimeState>);
    const seen = (extras: RuntimeExtras) => {
      const blocks = new Map<string, string>();
      const state = { boundary: 5, lastMessageId: chat.length - 1, activeCheckpointId: "start", blackboard: { values: {}, versions: {} } };
      const port = createPromisePort({
        getStory: () => lifeStory, getState: () => state as never, extras: () => extras, chatId: () => "chat-1", storyId: () => "life",
        chatWindow: (from, to) => windowOf(chat, from, to), chatRows: () => chat, historyFloor: () => 0, playerName: () => "Rin",
        journal: () => undefined, refresh: () => undefined,
      });
      const hosts = {
        prompt: { setStoryExtensionPrompt: (key: string, value: string) => { blocks.set(key, value); }, clearStoryExtensionPrompt: (key: string) => { blocks.delete(key); } },
        roster: { getActiveGroup: () => ({ id: "g", members: [], disabled_members: [] }), resolveGroupMemberId: (name: string) => `${name}.png`, chatRows: () => [], systemUserName: "SillyTavern System" },
        chat: { chatRows: () => chat, lastMessageText: () => "", chatWindow: () => ({ messages: [] }) },
        injection: { getCharacterNameById: (index: number) => ["Arin", "DM Narrator"][index], readInjectedPromptBlocks: () => [] },
      } as unknown as InjectorHosts;
      const injector = new MemoryInjector({
        getStory: () => lifeStory, getState: () => state as never, memory: () => extras.memory, enabled: () => true, capable: () => true, ledgerBindings: () => [],
        setPinnedOverflow: () => undefined, beatFor: () => "", hosts: () => hosts,
      });
      injector.addPrivateSource((rosterId) => port.reminder(rosterId));
      return { port, draft: () => { injector.update(); injector.onMemberDrafted(0); return blocks.get(EPISTEMIC_INJECTION_KEY) ?? ""; } };
    };
    const on = seen(onExtras);
    on.port.apply({ window: { from: 0, to: chat.length - 1 }, rejected: [], promiseLines: [`[promised] Arin | m=1 | "${PROMISE}"`] } as unknown as SharedReadAudit, []);
    expect(onExtras.promises?.rows).toHaveLength(1);
    const offExtras = extrasFor(lifeStory, "promises", true, onExtras.memory);
    offExtras.promises = onExtras.promises;
    const off = seen(offExtras);
    const sinks = (extras: RuntimeExtras, h: ReturnType<typeof seen>) => ({
      block: h.draft(), open: JSON.stringify(h.port.open()), hooks: h.port.hooks().join("\n"), player: JSON.stringify(promisesSlice(lifeStory, extras, {})),
    });
    const marked = (record: Record<string, string>) => Object.entries(record).filter(([, text]) => MARK.test(text)).map(([sink]) => sink);
    expect(marked(sinks(onExtras, on))).toEqual(["block", "open", "player"]);
    expect(marked(sinks(offExtras, off))).toEqual([]);
  });
});

describe("v3.0 38 H4: put-off threads off for this chat", () => {
  it("a stored put-off mark leaves the player's thread list, and a read can put nothing off", () => {
    const span = { chatId: "c", messageId: 2, revision: { swipeId: null, hash: "h" }, speaker: "Rin", isUser: true, span: [0, 6] as [number, number] };
    const deferred: ArcEntry = { ...ARC, history: [{ kind: "deferred", boundary: 2, messageId: 3, quote: "Later.", span }] };
    const story = { id: "s", title: "S", roster: [], chapters: [] } as unknown as NormalizedStory;
    const state = { activeCheckpointId: "c1", lastMessageId: 6, checkpointStartedBoundary: 0, boundary: 3, visitedPath: ["c1"] } as unknown as EngineState;
    const threads = (off: boolean) => {
      const settings = extrasFor(story, "deferrals", off).memory.settings;
      const sources = { extras: { memory: { arcs: [deferred], derived: [], entries: [], chapters: [], settings } }, openThreads: ["x"], promptBlocks: { own: [] }, chat: [],
        resting: (text: string) => text } as unknown as SnapshotSources;
      return { list: chapterParts(sources, story, state).openThreads, reads: settings.deferrals };
    };
    expect(threads(false)).toEqual({ list: [`${ARC.text}${PUT_OFF_LABEL}`], reads: true });
    expect(threads(true)).toEqual({ list: [ARC.text], reads: false });
  });
});

const rumorStory = parseStoryOrThrow({
  id: "rumor-off", title: "Rumor off", description: "",
  qualities: [{ key: "x", type: "bool", source: "extractor", rubric: "X?" }],
  checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }],
  transitions: [],
  roster: [
    { id: "narrator", name: "Narrator" },
    { id: "kel", name: "Kel", gossip: { talks_to: ["narrator"], contact: "any", delay: { boundaries: [0, 0] } } },
  ],
  rumors: [{ id: "ford", from: "kel", claim: "the Quorvex ford flooded at dawn" }],
});

describe("v3.0 38 H4: rumors off for this chat", () => {
  it("landed hearsay stays stored but reaches no member's block and no author row", () => {
    const port = (extras: RuntimeExtras) => createRumorPort({
      getStory: () => rumorStory, values: () => ({ x: false }), extras: () => extras, chatId: () => "chat-r", storyId: () => "rumor-off", enabledIds: () => ["narrator", "kel"],
      revisionAt: () => ({ swipeId: null, hash: "h" }), historyFloor: () => null, epistemic: () => [], refresh: () => undefined, heldKey: () => "",
      resync: () => undefined, persist: () => undefined, notify: () => undefined, journal: () => undefined,
    });
    const onExtras = extrasFor(rumorStory, "rumors", false);
    const on = port(onExtras);
    on.onBoundary({ boundary: 1, context: { lastMessageId: 2 } } as unknown as BoundaryResult);
    on.onBoundary({ boundary: 2, context: { lastMessageId: 4 } } as unknown as BoundaryResult);
    expect(onExtras.rumors?.hearsay.length).toBeGreaterThan(0);
    const offExtras = extrasFor(rumorStory, "rumors", true);
    offExtras.rumors = onExtras.rumors;
    const off = port(offExtras);
    expect(on.lines("narrator").join("\n")).toMatch(MARK);
    expect(JSON.stringify(rumorAuthorSlice(rumorStory, onExtras))).toMatch(MARK);
    expect(off.lines("narrator")).toEqual([]);
    expect(off.disclosures()).toEqual([]);
    expect(rumorAuthorSlice(rumorStory, offExtras)).toBeNull();
    off.onBoundary({ boundary: 3, context: { lastMessageId: 6 } } as unknown as BoundaryResult);
    expect(offExtras.rumors).toBe(onExtras.rumors);
  });
});

const is = (key: string, v: PrimitiveValue = true) => ({ q: key, op: "==", v });
const agendaStory = parseStoryOrThrow({
  title: "Agenda off", description: "",
  roster: [
    { id: "arin", name: "Arin", agenda: [{ id: "debt", goal: "Repay the smuggler", pace: "per_n_boundaries", every: 1, priority: 4,
      methods: [{ id: "sell", limit: "never sells a Quorvex heirloom", steps: [{ text: "sold the old ring" }, { text: "sold the boat" }, { text: "sold the Quorvex charts", asks: "bryn" }] }] }],
    commitments: [{ id: "map", to: "bryn", what: "bring back the Quorvex map", made_when: "start", kept_when: is("storm") }] },
    { id: "bryn", name: "Bryn" },
  ],
  qualities: [{ key: "storm", type: "bool", source: "extractor", rubric: "Storm?" }],
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "Begin." }],
  transitions: [],
});

describe("v3.0 38 H4: agendas off for this chat", () => {
  it("a plan with ways pauses (its way, limit and ask leave the member's lines) and a promise between characters is dropped; the aim and landed steps stay by design", () => {
    const engine = new StoryEngine({ now: () => 0, derive: (view) => deriveLife(agendaStory, view, []) });
    engine.useAgendaSwitch(() => true);
    engine.loadStory(agendaStory);
    for (const at of [2, 4]) engine.commitBoundary({ lastMessageId: at, chatLength: at + 1 });
    const values = engine.serialize().blackboard.values;
    const lines = (off: boolean) => privateLifeLines(agendaStory, values, "arin", [], 2, resolveFeatures(install(), agendaStory, off ? { agendas: "off" } : {}).agendas.enabled);
    expect(lines(false)).toMatch(MARK);
    expect(lines(true)).not.toMatch(MARK);
  });
});

describe("v3.0 38 H4: memory lore off for this chat", () => {
  it("memory blocks are injected unscanned, so stored memory cannot trigger lore", () => {
    const scans = (off: boolean) => {
      const seen: Array<boolean | undefined> = [];
      const scanned = effective(null, "memoryLore", off).worldInfo.scanMemory;
      scanningPromptHost({ setStoryExtensionPrompt: (_key, _text, _depth, scan) => { seen.push(scan); return { ok: true, changed: true }; }, clearStoryExtensionPrompt: () => ({ ok: true, changed: true }) }, () => scanned)
        .setStoryExtensionPrompt("story_orchestrator_memory_facts", "The Quorvex oath.", 4);
      return seen;
    };
    expect(scans(false)).toEqual([true]);
    expect(scans(true)).toEqual([false]);
  });
});

const patternStory: NormalizedStory = parseStoryOrThrow({
  id: "pattern-off", title: "Pattern off", description: "",
  qualities: [{ key: "climb_ok", type: "bool", source: "code", rubric: "?" }],
  checkpoints: [{ id: "start", name: "Start", objective: "o", type: "anchor", start: true, checks: [{ id: "climb", label: "Climb", quality: "climb_ok", roll: { sides: 20, target: 10 }, narrate: "public" }] }],
  transitions: [],
  roster: [{ id: "nar", name: "Narrator", view: "omniscient" }],
  patterns: [{ id: "second-try", steps: [{ kind: "check", id: "climb", to: "failure" }, { kind: "check", id: "climb", to: "success" }],
    label: { text: "The Quorvex cliff, won at the second try." }, hint: "Let the cliff feel conquered." }],
});

describe("v3.0 38 H4: patterns off for this chat", () => {
  it("a completed pattern stays stored but leaves the player's sheet and the recap", async () => {
    await loadPatternsKit();
    const ref = (to: string, boundary: number): EffectRef => ({ kind: "check", id: "climb", to, boundary, messageId: boundary * 2, chapterId: null, visible: true, authored: false, causes: [] });
    const onExtras = extrasFor(patternStory, "patterns", false);
    const port = createPatternsPort({
      engine: { historyFrom: () => ({ boundary: 0, messageId: 0 }) } as unknown as StoryEngine,
      loaded: () => ({ story: patternStory } as unknown as LoadedStory), extras: () => onExtras, enabled: () => onExtras.memory.settings.patterns !== false,
      persist: async () => undefined, notify: () => undefined, refresh: () => undefined,
    });
    port.onBoundary({ boundary: 1, context: { lastMessageId: 2 } } as unknown as BoundaryResult, { derived: [ref("failure", 1)] });
    port.onBoundary({ boundary: 2, context: { lastMessageId: 4 } } as unknown as BoundaryResult, { derived: [ref("success", 2)] });
    const state = { boundary: 2, activeCheckpointId: "start", visitedPath: ["start"], blackboard: { values: {}, versions: {}, latched: {} } } as unknown as EngineState;
    const sources = { enabled: ["nar"], resting: (text: string) => text };
    const shown = (extras: RuntimeExtras) => JSON.stringify([patternSlices(patternStory, { ...extras, ui: { ...extras.ui, authorView: false } }, state, sources).patterns,
      patternRecapLines(patternStory, extras, state, sources)]);
    const offExtras = extrasFor(patternStory, "patterns", true);
    offExtras.patterns = onExtras.patterns;
    expect(shown(onExtras)).toMatch(MARK);
    expect(shown(offExtras)).not.toMatch(MARK);
  });
});
