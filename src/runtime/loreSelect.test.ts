import { parseStoryOrThrow, type EngineState } from "@engine/index";
import { createJudgeGate, defaultJudgeSettings, JudgeBusyError, LORE_CONTENT_CHARS, LORE_RETRY_WAIT_MS, type JudgeRequest, type JudgeSettings } from "@judge/index";
import type { HostScannableEntry } from "@services/STAPI";
import { JudgeRuntime } from "./judge";
import { LoreSelector } from "./loreSelect";
import { settledWindowAccess } from "./settledWindow";
import { windowOf } from "@extraction/chatRows";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";
import { testOwnership } from "../../test/findings/testOwnership";
import type { ScanBufferView } from "./loreKeyMatch";
import type { LoreMember } from "@utils/wiCharacterFilter";

jest.mock("@services/STAPI", () => ({
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null,}));

const story = (loreSelect: Record<string, unknown> | undefined, roster: unknown[] = []) => parseStoryOrThrow({
  id: "lore-fixture",
  title: "Lore",
  description: "Lore-select fixture.",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [{ id: "guild", name: "The Guild", objective: "Sign up.", type: "anchor", start: true }],
  transitions: [],
  roster,
  ...(loreSelect ? { lore_select: loreSelect } : {}),
});

const entry = (world: string, uid: number, patch: Partial<HostScannableEntry> = {}): HostScannableEntry => ({ world, uid, comment: `${world} ${uid}`, content: `About ${uid}`, ...patch });
const scannable = [entry("Story Lore", 1), entry("Story Lore", 2), entry("Story Lore", 3, { disable: true }), entry("Story Lore", 4, { constant: true }), entry("Other Lore", 5), entry("story lore", 6)];
const P: Record<string, number> = { "Story Lore 1": 0.9, "Story Lore 2": 0.4, "Story Lore 3": 0.99, "story lore 6": 0.8 };

const setup = (options: {
  uses?: Partial<JudgeSettings["uses"]>;
  loreSelect?: Record<string, unknown>;
  fail?: boolean;
  forceFails?: boolean;
  window?: () => Array<{ speaker: string; text: string }>;
  entries?: HostScannableEntry[];
  buffer?: (type?: string) => ScanBufferView | null;
  drafted?: () => string | null;
  member?: () => LoreMember;
  roster?: unknown[];
  refuse?: (request: JudgeRequest, sent: number) => Error | null;
  wait?: (ms: number) => Promise<void>;
  delay?: (sent: number) => number;
  budget?: number;
} = {}) => {
  const settings: JudgeSettings = { ...defaultJudgeSettings(), enabled: true, uses: { ...defaultJudgeSettings().uses, loreSelect: true, ...options.uses } };
  let lastMessageId = 4;
  const requests: JudgeRequest[] = [];
  const lanes: Array<string | undefined> = [];
  const records: Array<{ use: string; p?: Record<string, number | string> }> = [];
  let skew = 0;
  let answered = 0;
  const judge = new JudgeRuntime({ ownership: testOwnership(),
    gate: createJudgeGate({ now: () => Date.now() + skew }),
    getSettings: () => settings,
    transport: async (request, call) => {
      requests.push(request);
      lanes.push(call.lane);
      const delay = options.delay?.(requests.length) ?? 0;
      if (delay) await new Promise((resolve) => { setTimeout(resolve, delay); });
      answered += 1;
      if (options.fail) throw new Error("down");
      const refused = options.refuse?.(request, requests.length);
      if (refused) throw refused;
      return { model: "jev-1.13.0", answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => [id, { type: "noul" as const, noul: Object.entries(P).find(([title]) => question.instructions.includes(`"${title}"`))?.[1] ?? 0.1 }])) };
    },
    status: async () => ({ configured: true }),
    record: (record) => records.push({ use: record.use, ...(record.p ? { p: record.p } : {}) }),
    context: () => ({ boundary: 1, messageId: 4 }),
  });
  const forced: HostScannableEntry[][] = [];
  // One mutable identity, used by BOTH the story the deps hand out and the ownership context, the
  // way the runtime keeps them in step (RunOwner reads the loaded record).
  let storyId = "lore-fixture";
  const context: RunContext = { chatId: "chat-1", storyId, storyHash: "h1", sessionEpoch: 1, windowRevision: 0 };
  const ownership: RunOwnership = { mint: (window) => mintToken(context, window), check: (token) => tokenMatches(context, token) };
  const selector = new LoreSelector({
    judge: () => judge,
    getStory: () => ({ ...story("loreSelect" in options ? options.loreSelect : { lorebooks: ["Story Lore"] }, options.roster), id: storyId }),
    getState: () => ({ activeCheckpointId: "guild" }) as unknown as EngineState,
    getWindow: options.window ?? (() => [{ speaker: "Max", text: `Who runs this place? (${lastMessageId})` }]),
    getChatId: () => "chat-1",
    getLastMessageId: () => lastMessageId,
    getEntries: async () => options.entries ?? scannable,
    force: async (entries) => { forced.push(entries); return options.forceFails ? { ok: false as const, reason: "the scan was refused" } : { ok: true as const, entries: entries.length }; },
    ownership,
    ...(options.buffer ? { getScanBuffer: options.buffer } : {}),
    ...(options.drafted ? { getDrafted: options.drafted } : {}),
    ...(options.member ? { getMember: options.member } : {}),
    ...(options.wait ? { wait: async (ms: number) => { skew += ms; await options.wait?.(ms); } } : {}),
    ...(options.budget !== undefined ? { pathBudget: () => options.budget ?? null } : {}),
  });
  return {
    selector, requests, lanes, records, forced, context, answered: () => answered,
    setLastMessageId: (id: number) => { lastMessageId = id; },
    setStoryId: (id: string) => { storyId = id; context.storyId = id; context.sessionEpoch += 1; },
  };
};

describe("LoreSelector (v2.2 plan 04)", () => {
  it("rates and forces only entries eligible for the drafted avatar and tags", async () => {
    const entries = [
      entry("Story Lore", 1, { characterFilter: { names: ["Arin"], tags: ["cast"] } }),
      entry("Story Lore", 2, { characterFilter: { names: ["Arin"], isExclude: true } }),
      entry("Story Lore", 6, { characterFilter: { tags: ["other"] } }),
    ];
    const env = setup({ entries, member: () => ({ filename: "Arin", tags: ["cast"] }) });
    await env.selector.select("GENERATION_STARTED");
    expect(Object.keys(env.requests[0].questions)).toHaveLength(1);
    expect(env.forced[0]).toEqual([entries[0]]);
  });

  it("does not reuse a forced selection when only the drafted member's tags change", async () => {
    let tags = ["cast"];
    const env = setup({ entries: [entry("Story Lore", 1, { characterFilter: { tags: ["cast"] } })], member: () => ({ filename: "Arin", tags }) });
    await env.selector.select("GENERATION_STARTED");
    expect(env.forced).toHaveLength(1);
    tags = [];
    await env.selector.select("GENERATION_STARTED");
    expect(env.forced).toHaveLength(1);
    expect(env.requests).toHaveLength(1);
  });

  it("discards a selection if the drafted member changes during rating", async () => {
    let filename = "Arin";
    const env = setup({ entries: [entry("Story Lore", 1)], member: () => ({ filename, tags: [] }), refuse: () => { filename = "Other"; return null; } });
    expect(await env.selector.select("GENERATION_STARTED")).toBeNull();
    expect(env.forced).toEqual([]);
    expect(env.selector.completeSelection()).toBeNull();
  });

  it("does nothing with the usage off or no authored scope", async () => {
    const off = setup({ uses: { loreSelect: false } });
    expect(await off.selector.select("MESSAGE_SENT")).toBeNull();
    const unscoped = setup({ loreSelect: undefined });
    expect(await unscoped.selector.select("MESSAGE_SENT")).toBeNull();
    expect([...off.requests, ...unscoped.requests]).toEqual([]);
  });

  it("asks only about scoped, enabled, non-constant entries, and forces the scan's own objects over the floor", async () => {
    const env = setup();
    const selection = await env.selector.select("MESSAGE_SENT");
    const asked = Object.values(env.requests[0].questions).map((question) => question.instructions.match(/Entry "([^"]+)"/)?.[1]);
    expect(asked).toEqual(["Story Lore 1", "Story Lore 2", "story lore 6"]);
    expect(selection).toEqual({ trigger: "MESSAGE_SENT", cached: false, picks: [{ world: "Story Lore", uid: 1, comment: "Story Lore 1", p: 0.9 }, { world: "story lore", uid: 6, comment: "story lore 6", p: 0.8 }], left: [] });
    expect(env.forced).toEqual([[scannable[0], scannable[5]]]);
    expect(env.records).toEqual([{ use: "lore", p: { trigger: "MESSAGE_SENT", "Story Lore 1": 0.9, "story lore 6": 0.8 } }]);
  });

  it("re-forces the same picks without asking again at the same message, and asks again at the next", async () => {
    const env = setup();
    await env.selector.select("GENERATION_STARTED");
    const again = await env.selector.select("GENERATION_STARTED");
    expect(again?.cached).toBe(true);
    expect(env.requests).toHaveLength(1);
    expect(env.forced).toHaveLength(2);
    env.setLastMessageId(5);
    await env.selector.select("GENERATION_STARTED");
    expect(env.requests).toHaveLength(2);
  });

  it("forces nothing when the judge fails, and honours an authored top_k", async () => {
    const failed = setup({ fail: true });
    expect((await failed.selector.select("MESSAGE_SENT"))?.picks).toEqual([]);
    expect(failed.forced).toEqual([]);
    expect(failed.records[0]).toMatchObject({ use: "lore" });
    const one = setup({ loreSelect: { lorebooks: ["Story Lore"], top_k: 1 } });
    expect((await one.selector.select("MESSAGE_SENT"))?.picks.map((pick) => pick.uid)).toEqual([1]);
  });

  // v2.3 plan 11 §Fault matrix. A force the host refused used to be reported exactly like one that
  // landed: the selection came back with its picks and the caller had no way to tell that the next
  // generation would scan on ST's ordinary keywords instead.
  it("reports no selection when the host refuses the force, and does not claim it applied", async () => {
    const env = setup({ forceFails: true });
    expect(await env.selector.select("MESSAGE_SENT")).toBeNull();
    expect(env.forced).toEqual([[scannable[0], scannable[5]]]);
    const again = await env.selector.select("MESSAGE_SENT");
    expect(again).toBeNull();
    expect(env.requests).toHaveLength(1);
  });

  // The hole the first reading of this file could not see, and the reason the fix is in the key
  // rather than in a token: the token is minted at the START of a call, so by construction it
  // cannot tell that a cache entry was built under a story the chat has since left. The key names
  // the chat, the message and the scope — so a swap to a story with the SAME lore scope matched the
  // departed story's cache and forced ITS picks into the new story's next generation. A token
  // check would have returned true here.
  it("does not reuse a cached selection after the chat swaps stories under the same lore scope", async () => {
    const env = setup();
    await env.selector.select("MESSAGE_SENT");
    expect(env.forced).toHaveLength(1);
    env.setStoryId("a-story-that-replaced-it");
    const after = await env.selector.select("MESSAGE_SENT");
    expect(after?.cached).toBe(false);
    expect(env.forced).toHaveLength(2);
    // The transport count does NOT move: the question is byte-identical, so the judge's own session
    // cache answers it. `cached: false` and the second force are what say the LORE cache was not
    // reused — the two caches are separate and only one of them was scoped to a story.
    expect(env.requests).toHaveLength(1);
  });
});

describe("L5: the complete selection exclusive mode may act on", () => {
  it("records this generation's picks only when every chunk answered and the force landed", async () => {
    const env = setup();
    await env.selector.select("MESSAGE_SENT");
    expect(env.selector.completeSelection()).toEqual({ chatId: "chat-1", storyKey: expect.stringMatching(/^lore-fixture@[0-9a-f]{8}$/), messageId: 4, picks: [{ world: "Story Lore", uid: 1 }, { world: "story lore", uid: 6 }], left: [] });
  });

  it("X3: a judge that did not answer leaves no selection, so the keyword scan stands", async () => {
    const env = setup({ fail: true });
    await env.selector.select("MESSAGE_SENT");
    expect(env.selector.completeSelection()).toBeNull();
  });

  it("X3: a refused force leaves no selection", async () => {
    const env = setup({ forceFails: true });
    await env.selector.select("MESSAGE_SENT");
    expect(env.selector.completeSelection()).toBeNull();
  });

  it("the cached re-force at the same message keeps the picks; another story's ask at a new message records its own", async () => {
    const env = setup();
    await env.selector.select("MESSAGE_SENT");
    await env.selector.select("GENERATION_STARTED");
    expect(env.selector.completeSelection()?.picks).toHaveLength(2);
    env.setLastMessageId(6);
    env.setStoryId("elsewhere");
    await env.selector.select("GENERATION_STARTED");
    expect(env.selector.completeSelection()).toMatchObject({ storyKey: expect.stringMatching(/^elsewhere@[0-9a-f]{8}$/), messageId: 6 });
  });
});

describe("Sol finding 10: a discarded swipe cannot steer lore selection", () => {
  const discarded = "The innkeeper hands over the cellar key and points at the trapdoor.";
  const before = [{ name: "Mara", is_user: false, mes: "Welcome to the inn." }, { name: "Max", is_user: true, mes: "Where is the cellar?" }];
  const swiping = [...before, { name: "Mara", is_user: false, mes: discarded, swipes: [discarded], swipe_id: 1 }];
  const windowOver = (chat: unknown[]) => settledWindowAccess(() => chat, (from, to) => windowOf(chat, from, to), 8).recentWindow;

  it("asks the judge exactly what it asks for the same chat with that reply removed", async () => {
    const during = setup({ window: windowOver(swiping) });
    const equivalent = setup({ window: windowOver(before) });
    await during.selector.select("GENERATION_STARTED");
    await equivalent.selector.select("GENERATION_STARTED");
    expect(during.requests).toEqual(equivalent.requests);
    expect(JSON.stringify(during.requests)).not.toContain("cellar key");
  });

  it("control: the raw chat would have carried it", async () => {
    const raw = setup({ window: () => swiping.map((row) => ({ speaker: row.name, text: row.mes })) });
    await raw.selector.select("GENERATION_STARTED");
    expect(JSON.stringify(raw.requests)).toContain("cellar key");
  });
});

const buffer = (messages: string[], patch: Partial<ScanBufferView> = {}): ScanBufferView => ({ messages, depth: 2, caseSensitive: false, matchWholeWords: true, ...patch });
const keyed = (uid: number, key: string[], patch: Partial<HostScannableEntry> = {}) => entry("Story Lore", uid, { key, ...patch });

describe("R12: entries ST's own scan already settles never reach the judge", () => {
  const asked = (env: ReturnType<typeof setup>) => env.requests.flatMap((request) => Object.values(request.questions).map((question) => question.instructions.match(/Entry "([^"]+)"/)?.[1]));
  const entries = [keyed(1, ["harbour"]), keyed(2, ["lighthouse"]), keyed(3, ["Arin"]), keyed(4, ["the Warden"])];

  it("drops an entry whose keyword is in this generation's scan buffer, and records it as left to the scan", async () => {
    const env = setup({ entries, buffer: () => buffer(["Max: we sail from the harbour at dawn", "Mara: welcome aboard"]) });
    const selection = await env.selector.select("MESSAGE_SENT");
    expect(asked(env)).toEqual(["Story Lore 2", "Story Lore 3", "Story Lore 4"]);
    expect(selection?.left).toEqual([{ world: "Story Lore", uid: 1, comment: "Story Lore 1", reason: "keyword" }]);
    expect(env.selector.completeSelection()?.left).toEqual([{ world: "Story Lore", uid: 1 }]);
  });

  it("rates a NOT entry only when a scanned extension prompt could hold its secondary key; otherwise ST settles it (world-info.js:4718-4726, 4966-4975)", async () => {
    const not = [keyed(1, ["harbour"], { selective: true, selectiveLogic: 2, keysecondary: ["dragon"] }), keyed(2, ["harbour"], { selective: true, selectiveLogic: 0, keysecondary: ["lights"] })];
    const view = (injected: boolean) => () => buffer(["Max: the harbour lights are out"], { injected });
    const clean = setup({ entries: not, buffer: view(false) });
    const settled = await clean.selector.select("MESSAGE_SENT");
    expect(asked(clean)).toEqual([]);
    expect(settled?.left.map((item) => item.uid)).toEqual([1, 2]);
    const held = setup({ entries: not, buffer: view(true) });
    await held.selector.select("MESSAGE_SENT");
    expect(asked(held)).toEqual(["Story Lore 1"]);
  });

  it("does not reuse a selection at the same message after scanned memory starts or stops holding text", async () => {
    const not = [keyed(1, ["harbour"], { selective: true, selectiveLogic: 2, keysecondary: ["storm"] })];
    let injected = true;
    const env = setup({ entries: not, buffer: () => buffer(["Max: the harbour bell rings"], { injected }) });
    const scanned = await env.selector.select("GENERATION_STARTED", "normal");
    expect(scanned?.picks.map((pick) => pick.uid)).toEqual([1]);
    injected = false;
    const settled = await env.selector.select("GENERATION_STARTED", "normal");
    expect(settled?.cached).toBe(false);
    expect(settled?.left.map((item) => `${item.uid}:${item.reason}`)).toEqual(["1:keyword"]);
    injected = true;
    const again = await env.selector.select("GENERATION_STARTED", "normal");
    expect(again?.left).toEqual([]);
    expect(again?.picks.map((pick) => pick.uid)).toEqual([1]);
  });

  it("drops an entry about the drafted member, by card name or roster alias", async () => {
    const roster = [{ id: "arin", name: "Arin", role: "guide" }, { id: "keeper", name: "Old Keeper", aliases: ["the Warden"], role: "keeper" }];
    const arin = setup({ entries, roster, drafted: () => "Arin" });
    await arin.selector.select("GENERATION_STARTED");
    expect(asked(arin)).toEqual(["Story Lore 1", "Story Lore 2", "Story Lore 4"]);
    const keeper = setup({ entries, roster, drafted: () => "Old Keeper" });
    await keeper.selector.select("GENERATION_STARTED");
    expect(asked(keeper)).toEqual(["Story Lore 1", "Story Lore 2", "Story Lore 3"]);
  });

  it("control: with no scan buffer and no drafted member every candidate is asked about", async () => {
    const env = setup({ entries });
    await env.selector.select("MESSAGE_SENT");
    expect(asked(env)).toEqual(["Story Lore 1", "Story Lore 2", "Story Lore 3", "Story Lore 4"]);
  });

  it("keeps the picks of the entries it still asks about", async () => {
    const all = setup({ entries: [...entries, keyed(5, ["unrelated"], { comment: "Story Lore 2" })] });
    const filtered = setup({ entries: [...entries, keyed(5, ["unrelated"], { comment: "Story Lore 2" })], buffer: () => buffer(["Max: the harbour"]) });
    const before = (await all.selector.select("MESSAGE_SENT"))?.picks.filter((pick) => pick.uid !== 1);
    const after = (await filtered.selector.select("MESSAGE_SENT"))?.picks;
    expect(after).toEqual(before);
  });

  it("a different drafted member at the same message is a different selection, never a cached one", async () => {
    let drafted = "Arin";
    const env = setup({ entries, roster: [{ id: "arin", name: "Arin" }, { id: "mara", name: "Mara" }], drafted: () => drafted });
    await env.selector.select("GENERATION_STARTED");
    drafted = "Mara";
    expect((await env.selector.select("GENERATION_STARTED"))?.cached).toBe(false);
  });

  it("never asks about an entry whose generation triggers leave this generation out, since ST checks triggers before a forced entry (world-info.js:4807-4812)", async () => {
    const triggered = [keyed(1, ["dragon"], { triggers: ["quiet"] }), keyed(2, ["lighthouse"], { triggers: ["normal"] }), keyed(3, ["Warden"])];
    const loud = setup({ entries: triggered, buffer: () => ({ ...buffer(["Max: hello"]), trigger: "normal" }) });
    await loud.selector.select("GENERATION_STARTED", "normal");
    expect(asked(loud)).toEqual(["Story Lore 2", "Story Lore 3"]);
    const unknown = setup({ entries: triggered, buffer: () => ({ ...buffer(["Max: hello"]), trigger: null }) });
    await unknown.selector.select("MESSAGE_SENT");
    expect(asked(unknown)).toEqual(["Story Lore 1", "Story Lore 2", "Story Lore 3"]);
  });

  it("a swipe reads the buffer without the reply it replaces", async () => {
    const types: Array<string | undefined> = [];
    const env = setup({ entries, buffer: (type) => { types.push(type); return null; } });
    await env.selector.select("GENERATION_STARTED", "swipe");
    expect(types).toEqual(["swipe"]);
  });

  it("measured: calls per reply on a 263-candidate library, before and after", async () => {
    const library = Array.from({ length: 263 }, (_, index) => keyed(index + 1, [`topic${index + 1}`]));
    const cast = ["Arin", "Mara", "Old Keeper", "Max"];
    library.push(...cast.map((name, index) => keyed(300 + index, [name])));
    const mentioned = Array.from({ length: 24 }, (_, index) => `topic${index * 10 + 1}`);
    const scan = () => buffer([`Mara: about ${mentioned.slice(0, 12).join(", ")}`, `Max: and ${mentioned.slice(12).join(", ")}`, "Arin: earlier"]);
    const roster = cast.map((name) => ({ id: name.toLowerCase().replace(/\s+/g, "-"), name }));
    const before = setup({ entries: library, roster });
    await before.selector.select("GENERATION_STARTED");
    const after = setup({ entries: library, roster, buffer: scan, drafted: () => "Arin" });
    const selection = await after.selector.select("GENERATION_STARTED");
    const rated = (env: ReturnType<typeof setup>) => env.requests.reduce((sum, request) => sum + Object.keys(request.questions).length, 0);
    expect({ before: { candidates: rated(before), calls: before.requests.length }, after: { candidates: rated(after), calls: after.requests.length } })
      .toEqual({ before: { candidates: 267, calls: 1 }, after: { candidates: 240, calls: 1 } });
    expect(selection?.left.filter((item) => item.reason === "keyword")).toHaveLength(26);
    expect(selection?.left.filter((item) => item.reason === "self")).toHaveLength(1);
  });
});

describe("F21: a chunk the plugin turned away is asked once more, so exclusive mode gets a complete selection", () => {
  const library = Array.from({ length: 263 }, (_, index) => entry("Story Lore", index + 1, { comment: `Story Lore ${index + 1}`, content: "x".repeat(LORE_CONTENT_CHARS) }));
  const secondChunk = (request: JudgeRequest) => Object.values(request.questions).some((question) => question.instructions.includes('"Story Lore 263"'));
  const waits: number[] = [];
  const wait = async (ms: number) => { waits.push(ms); };

  it("re-asks only the refused chunk after the cool-down and records the complete selection", async () => {
    waits.length = 0;
    const env = setup({ entries: library, wait, refuse: (request, sent) => (secondChunk(request) && sent <= 2 ? new JudgeBusyError(429, 700) : null) });
    await env.selector.select("MESSAGE_SENT");
    expect(env.requests.filter(secondChunk)).toHaveLength(2);
    expect(env.requests.filter((request) => !secondChunk(request))).toHaveLength(1);
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeGreaterThan(0);
    expect(waits[0]).toBeLessThanOrEqual(LORE_RETRY_WAIT_MS);
    expect(env.selector.completeSelection()?.picks).toEqual([{ world: "Story Lore", uid: 3 }, { world: "Story Lore", uid: 1 }]);
  });

  it("control: refused twice, the selection stays incomplete and the keyword scan stands", async () => {
    const env = setup({ entries: library, wait, refuse: (request) => (secondChunk(request) ? new JudgeBusyError(429, 700) : null) });
    await env.selector.select("MESSAGE_SENT");
    expect(env.requests.filter(secondChunk)).toHaveLength(2);
    expect(env.selector.completeSelection()).toBeNull();
  });

  it("control: a cool-down longer than the reply path can wait is not waited out", async () => {
    waits.length = 0;
    const env = setup({ entries: library, wait, refuse: (request, sent) => (secondChunk(request) && sent <= 2 ? new JudgeBusyError(429, LORE_RETRY_WAIT_MS + 2000) : null) });
    await env.selector.select("MESSAGE_SENT");
    expect(waits).toEqual([]);
    expect(env.requests.filter(secondChunk)).toHaveLength(1);
    expect(env.selector.completeSelection()).toBeNull();
  });

  it("control: a judge error is not retried", async () => {
    const env = setup({ entries: library, wait, refuse: (request) => (secondChunk(request) ? new Error("bad answer") : null) });
    await env.selector.select("MESSAGE_SENT");
    expect(env.requests.filter(secondChunk)).toHaveLength(1);
    expect(env.selector.completeSelection()).toBeNull();
  });
});

describe("v3.0 38 R1: the reply path waits at most the turn's budget for the lore judge", () => {
  const library = Array.from({ length: 263 }, (_, index) => entry("Story Lore", index + 1, { comment: `Story Lore ${index + 1}`, content: "x".repeat(LORE_CONTENT_CHARS) }));
  const secondChunk = (request: JudgeRequest) => Object.values(request.questions).some((question) => question.instructions.includes('"Story Lore 263"'));
  const flush = () => new Promise((resolve) => { setTimeout(resolve, 0); });

  it("a slow judge is not waited past the budget, and its late answer serves the rest of the round", async () => {
    const env = setup({ budget: 10, delay: (sent) => (sent === 1 ? 40 : 0) });
    const first = await env.selector.select("MESSAGE_SENT");
    expect(env.answered()).toBe(0);
    expect(first?.picks).toEqual([]);
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    const second = await env.selector.select("GENERATION_STARTED", "normal");
    expect(env.requests).toHaveLength(1);
    expect(second?.picks.map((pick) => pick.uid)).toEqual([1, 6]);
  });

  it("the budget is per player turn: a later generation in the same turn does not wait again", async () => {
    let drafted: string | null = null;
    const env = setup({ budget: 10, delay: () => 40, drafted: () => drafted, roster: [{ id: "arin", name: "Arin" }] });
    await env.selector.select("MESSAGE_SENT");
    drafted = "Arin";
    await env.selector.select("GENERATION_STARTED", "normal");
    expect(env.requests).toHaveLength(2);
    expect(env.answered()).toBeLessThan(2);
  });

  it("after a busy judge in the last minute the refused chunk is re-asked off the path, not waited for", async () => {
    const waits: number[] = [];
    const held: Array<() => void> = [];
    const wait = (ms: number) => {
      waits.push(ms);
      return waits.length === 1 ? Promise.resolve() : new Promise<void>((resolve) => { held.push(resolve); });
    };
    const env = setup({ entries: library, budget: 1500, wait, refuse: (request, sent) => (secondChunk(request) && (sent === 2 || sent === 5) ? new JudgeBusyError(429, 700) : null) });
    await env.selector.select("MESSAGE_SENT");
    env.setLastMessageId(6);
    const before = env.requests.length;
    await env.selector.select("MESSAGE_SENT");
    expect(waits).toHaveLength(2);
    expect(env.requests.length - before).toBe(2);
    held.forEach((release) => release());
    await flush();
    await flush();
    expect(env.requests.length - before).toBe(3);
    expect(env.lanes.slice(before)).toEqual(["path", "path", "background"]);
  });

  it("control: budget off keeps the old retry on the path", async () => {
    const waits: number[] = [];
    const env = setup({ entries: library, wait: async (ms) => { waits.push(ms); }, refuse: (request, sent) => (secondChunk(request) && sent <= 2 ? new JudgeBusyError(429, 700) : null) });
    await env.selector.select("MESSAGE_SENT");
    env.setLastMessageId(6);
    await env.selector.select("MESSAGE_SENT");
    expect(waits).toHaveLength(1);
    expect(env.selector.completeSelection()?.picks).toEqual([{ world: "Story Lore", uid: 3 }, { world: "Story Lore", uid: 1 }]);
  });

  it("a healthy judge answers inside the budget with the same picks as without one", async () => {
    const on = setup({ budget: 1500 });
    const off = setup();
    const [withBudget, without] = [await on.selector.select("MESSAGE_SENT"), await off.selector.select("MESSAGE_SENT")];
    expect(withBudget?.picks).toEqual(without?.picks);
    expect(on.selector.completeSelection()).toEqual(off.selector.completeSelection());
  });
});

describe("v2.8 01 C12: one ask per entry per scene, shared by every generation at that message", () => {
  const entries = [keyed(1, ["harbour"]), keyed(2, ["lighthouse"]), keyed(3, ["Arin"]), keyed(4, ["the Warden"])];
  const roster = [{ id: "arin", name: "Arin" }, { id: "mara", name: "Mara" }];
  const questionsAsked = (env: ReturnType<typeof setup>) => env.requests.reduce((sum, request) => sum + Object.keys(request.questions).length, 0);

  it("a speaker redirect at the player's message asks nothing new, and picks from the scores the send already paid for", async () => {
    let drafted: string | null = null;
    const env = setup({ entries, roster, drafted: () => drafted });
    const sent = await env.selector.select("MESSAGE_SENT");
    drafted = "Arin";
    const redirected = await env.selector.select("GENERATION_STARTED", "normal");
    expect(env.requests).toHaveLength(1);
    expect(redirected?.cached).toBe(false);
    expect(redirected?.picks).toEqual(sent?.picks.filter((pick) => pick.uid !== 3));
    expect(redirected?.left).toEqual([{ world: "Story Lore", uid: 3, comment: "Story Lore 3", reason: "self" }]);
    expect(env.selector.completeSelection()?.picks).toEqual(redirected?.picks.map(({ world, uid }) => ({ world, uid })));
  });

  it("measured: requests for a send and its redirected draft, before (one per generation) and after", async () => {
    let drafted: string | null = null;
    const env = setup({ entries, roster, drafted: () => drafted });
    await env.selector.select("MESSAGE_SENT");
    drafted = "Mara";
    await env.selector.select("GENERATION_STARTED", "normal");
    drafted = "Arin";
    await env.selector.select("GENERATION_STARTED", "normal");
    expect({ requests: env.requests.length, questions: questionsAsked(env) }).toEqual({ requests: 1, questions: 4 });
  });

  it("asks only the entries a refused chunk left unscored when the next generation at the message comes", async () => {
    const library = Array.from({ length: 263 }, (_, index) => entry("Story Lore", index + 1, { comment: `Story Lore ${index + 1}`, content: "x".repeat(LORE_CONTENT_CHARS) }));
    const secondChunk = (request: JudgeRequest) => Object.values(request.questions).some((question) => question.instructions.includes('"Story Lore 263"'));
    let refusing = true;
    const env = setup({ entries: library, refuse: (request) => (refusing && secondChunk(request) ? new Error("bad answer") : null) });
    await env.selector.select("MESSAGE_SENT");
    expect(env.selector.completeSelection()).toBeNull();
    const firstAsks = env.requests.length;
    refusing = false;
    await env.selector.select("GENERATION_STARTED", "normal");
    expect(env.requests.slice(firstAsks)).toHaveLength(1);
    expect(env.requests.slice(firstAsks).every(secondChunk)).toBe(true);
    expect(env.selector.completeSelection()?.picks).toEqual([{ world: "Story Lore", uid: 3 }, { world: "Story Lore", uid: 1 }]);
  });

  it("control: a new message is a new scene and asks again", async () => {
    const env = setup({ entries });
    await env.selector.select("MESSAGE_SENT");
    env.setLastMessageId(5);
    await env.selector.select("GENERATION_STARTED", "normal");
    expect(env.requests).toHaveLength(2);
  });

  it("control: a changed window at the same message id asks again", async () => {
    let text = "Who runs the harbour?";
    const env = setup({ entries, window: () => [{ speaker: "Max", text }] });
    await env.selector.select("MESSAGE_SENT");
    text = "Who runs the lighthouse?";
    await env.selector.select("GENERATION_STARTED", "normal");
    expect(env.requests).toHaveLength(2);
  });

  it("control: another story at the same message never reads the first story's scores", async () => {
    const env = setup({ entries, window: () => [{ speaker: "Max", text: "same words" }] });
    await env.selector.select("MESSAGE_SENT");
    env.setStoryId("another");
    const after = await env.selector.select("GENERATION_STARTED", "normal");
    expect(after?.cached).toBe(false);
    expect(env.records.filter((record) => record.use === "lore")).toHaveLength(2);
  });

  it("a changed window invalidates the same generation's complete cache too", async () => {
    let text = "Who runs the harbour?";
    const env = setup({ entries, window: () => [{ speaker: "Max", text }] });
    await env.selector.select("GENERATION_STARTED", "normal");
    text = "Who runs the lighthouse?";
    expect((await env.selector.select("GENERATION_STARTED", "normal"))?.cached).toBe(false);
    expect(env.requests).toHaveLength(2);
  });

  it("an edited entry invalidates the scores and the complete cache at the same message", async () => {
    const library = [keyed(1, ["harbour"])];
    const env = setup({ entries: library });
    await env.selector.select("GENERATION_STARTED", "normal");
    library[0].content = "The harbour now has a new owner.";
    expect((await env.selector.select("GENERATION_STARTED", "normal"))?.cached).toBe(false);
    expect(env.requests).toHaveLength(2);
  });
});

describe("v2.8 35 G7 (R14): a swipe's lore pick never reads the reply being replaced", () => {
  const window = () => [{ speaker: "Max", text: "Who runs this place?" }, { speaker: "Arin", text: "REPLACED-REPLY: the old guildmaster does." }];

  it("swipe: the judge request holds the player's line and not the reply the swipe replaces", async () => {
    const env = setup({ window });
    await env.selector.select("GENERATION_STARTED", "swipe");
    expect(env.requests).toHaveLength(1);
    expect(JSON.stringify(env.requests)).toContain("Who runs this place?");
    expect(JSON.stringify(env.requests)).not.toContain("REPLACED-REPLY");
  });

  it("control: a normal generation reads the whole window", async () => {
    const env = setup({ window });
    await env.selector.select("GENERATION_STARTED", "normal");
    expect(JSON.stringify(env.requests)).toContain("REPLACED-REPLY");
  });
});
