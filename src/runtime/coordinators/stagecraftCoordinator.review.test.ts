import { textModel } from "../../../test/support/modelCall";
import { authorAcceptsPending } from "../../../test/support/curatorAccept";
// Promoted from the 2026-09-18 external review (scripts/review/reviewRegression.test.ts).
// Each finding() states the contract the fix must satisfy; test/findings/ledger.json says whether
// it is still open and, while open, the reason it must fail with. See v2.3 plan 01 §A.

import { StoryEngine, parseStoryOrThrow } from "@engine/index";
import { StagecraftCoordinator } from "@runtime/coordinators/stagecraftCoordinator";
import { createStagecraft } from "@runtime/extras";
import type { WardenCheckInput } from "@stagecraft/index";
import { mintToken, tokenMatches, type RunContext, type RunToken } from "../runToken";
import { control, finding, must } from "../../../test/findings/ledger";

const host = {
  loadLorebook: jest.fn(),
  upsertWIEntry: jest.fn(),
  // The write edge reads the entry itself (R2). The fake book tracks one entry, so this is the same
  // state `upsertWIEntry` writes and the rollback restores.
  readWIEntry: jest.fn(),
  readWIEntryAt: jest.fn(),
  restoreWIEntryAt: jest.fn(),
  updateWIEntryByUid: jest.fn(),
  enableWIEntry: jest.fn(),
  disableWIEntry: jest.fn(),
  getContext: () => ({ chat: chatRef.current, extensionSettings: {} }),
  listAllLorebooks: () => ["Existing user book"],
};
const { loadLorebook, upsertWIEntry, readWIEntry, readWIEntryAt, restoreWIEntryAt, updateWIEntryByUid, enableWIEntry, disableWIEntry } = host;

const callExtractionModel = jest.fn(async (..._args: unknown[]): Promise<string> => "");

const chatRef = { current: [] as unknown[] };

const story = () => parseStoryOrThrow({
  id: "review-independent",
  title: "Review crossing",
  description: "Independent fixture",
  qualities: [
    { key: "crossed", type: "bool", source: "extractor", rubric: "Crossed?" },
    { key: "outside", type: "bool", source: "extractor", rubric: "Outside scope?" },
    { key: "locked", type: "bool", source: "code", rubric: "Code owns lock" },
  ],
  checkpoints: [
    { id: "bank", name: "Bank", objective: "Cross", type: "anchor", start: true, effects: { world_info: { enable: [{ lorebook: "Review Lore", comments: ["Gated gate"] }] } } },
    { id: "island", name: "Island", objective: "Rest", type: "anchor" },
  ],
  transitions: [{ id: "cross", from: "bank", to: "island", priority: 0, gate: { q: "crossed", op: "==", v: true } }],
  roster: [],
  stagecraft: { lorebooks: ["Review Lore"] },
});

const wardenGate: { check: ((reply: { speaker: string; text: string }, facts: string[]) => Promise<{ facts: string[]; text: string } | null>) | null } = { check: null };
const wardenFacts = { current: [] as string[] };

function harness(options: { uidKnown?: boolean } = {}) {
  const engine = new StoryEngine();
  engine.loadStory(story());
  let state = createStagecraft();
  state.settings = { ...state.settings, curatorEnabled: true, acceptMode: "auto" };
  let content = "Original";
  let messageId = 10;
  // The chat this work belongs to. `switchChat` moves it, exactly as opening another chat does.
  let chatId = "chat-a";
  const context = (): RunContext => ({ chatId, storyId: "review-independent", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null });
  let disabled = false;
  // V10: the author can rename the entry after a curator write; the revert must still find it.
  let comment = "Bridge";
  const uid = options.uidKnown === false ? undefined : 1;
  (loadLorebook as jest.Mock).mockImplementation(async () => ({ entries: { 1: { uid: 1, comment, content, key: ["bridge"], disable: disabled } } }));
  (readWIEntry as jest.Mock).mockImplementation(async (_book: string, name: string) => (name === comment ? { content, keys: ["bridge"], constant: false, disabled, uid } : null));
  (readWIEntryAt as jest.Mock).mockImplementation(async (target: { uid: number }) => (target.uid === 1 ? { comment, content, keys: ["bridge"], constant: false, disabled, uid: 1 } : null));
  (restoreWIEntryAt as jest.Mock).mockImplementation(async (target: { uid: number }, image: { content: string; disabled: boolean }) => {
    if (target.uid !== 1) return { ok: false, reason: "no such entry" };
    content = image.content;
    disabled = image.disabled;
    return { ok: true, confirmed: true };
  });
  (updateWIEntryByUid as jest.Mock).mockImplementation(async (target: { uid: number }, patch: { content?: string; disabled?: boolean }) => {
    if (target.uid !== 1) return { ok: false, reason: "no such entry" };
    if (patch.content !== undefined) content = patch.content;
    if (patch.disabled !== undefined) disabled = patch.disabled;
    return { ok: true, confirmed: true };
  });
  (upsertWIEntry as jest.Mock).mockImplementation(async (_book, _entry, text) => { content = text; return "updated"; });
  (enableWIEntry as jest.Mock).mockImplementation(async () => { disabled = false; return { ok: true, changed: true }; });
  (disableWIEntry as jest.Mock).mockImplementation(async () => { disabled = true; return { ok: true, changed: true }; });
  const coordinator = new StagecraftCoordinator({ hosts: { prompt: host, chat: { chatRows: () => host.getContext().chat }, player: { getPlayerName: () => "Max" }, curator: host } as never,
    getStory: story,
    getState: () => ({ ...engine.serialize(), boundary: messageId, lastMessageId: messageId }),
    getStagecraft: () => state,
    setStagecraft: (next: typeof state) => { state = next; },
    model: textModel(callExtractionModel),
    getCanon: () => "",
    getOpenArcs: () => [],
    journal: () => {},
    persist: async () => {},
    notify: () => {},
    warden: { check: async (input: WardenCheckInput) => { const note = await wardenGate.check!(input.reply, input.facts); return note ? [{ family: "continuity" as const, ...note }] : null; }, facts: () => wardenFacts.current.map((text) => ({ id: text, text })), nudgeActive: () => false },
    ownership: { mint: () => mintToken(context()), check: (token: RunToken) => tokenMatches(context(), token) },
  } as never);
  return {
    coordinator,
    get state() { return state; },
    get content() { return content; },
    next: () => { messageId += 1; },
    rename: (name: string) => { comment = name; },
    switchChat: () => {
      chatId = "chat-b";
      state = createStagecraft();
      state.settings = { ...state.settings, curatorEnabled: true, acceptMode: "auto" };
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  chatRef.current = [];
  wardenFacts.current = [];
  wardenGate.check = null;
});

control("a normal same-session curator write applies", async () => {
  const h = harness();
  (callExtractionModel as jest.Mock).mockResolvedValue("[rewrite] Bridge || First");
  await h.coordinator.runCuratorPass();
  await authorAcceptsPending(h.coordinator);
  await h.coordinator.applyAccepted();
  expect(h.content).toBe("First");
});

finding("R1", async () => {
  const h = harness();
  let release!: (value: string) => void;
  (callExtractionModel as jest.Mock).mockImplementation(() => new Promise((resolve) => { release = resolve; }));
  const pending = h.coordinator.runCuratorPass();
  await Promise.resolve();
  await Promise.resolve();
  h.switchChat();
  release("[rewrite] Bridge || Old chat fact");
  await pending;
  must(h.state.proposals.length === 0, `a curator result started in the previous chat was written into this chat (${h.state.proposals.length} proposal(s) landed)`);
});

finding("R2", async () => {
  const h = harness();
  for (const text of ["First", "Second"]) {
    (callExtractionModel as jest.Mock).mockResolvedValue(`[rewrite] Bridge || ${text}`);
    await h.coordinator.runCuratorPass();
    await authorAcceptsPending(h.coordinator);
    await h.coordinator.applyAccepted();
    h.next();
  }
  expect(h.content).toBe("Second");
  await h.coordinator.revertAppliedSince(10);
  must(h.content === "Original", `reverting two writes to one entry restored the intermediate text, not the original before-image (entry now reads "${h.content}")`);
});

finding("R3", async () => {
  const h = harness();
  (updateWIEntryByUid as jest.Mock).mockResolvedValue({ ok: false, reason: "refused" });
  (callExtractionModel as jest.Mock).mockResolvedValue("[disable] Bridge");
  await h.coordinator.runCuratorPass();
  await authorAcceptsPending(h.coordinator);
  const applied = await h.coordinator.applyAccepted();
  must(applied === 0 && h.state.proposals[0].ops[0].status === "failed", `a host write that returned false was counted as applied (applied=${applied}, status=${h.state.proposals[0].ops[0].status})`);
});


control("R3, the OTHER host path: a failed upsert is not counted as applied either", async () => {
  // R3 says "a false host result must not be reported as applied". Its reproduction covers only
  // the disable path. v2.4 plan 06 T17.2: every curator write is now one uid-addressed update, so
  // the other path is the text write through the same seam, refused.
  const h = harness();
  (updateWIEntryByUid as jest.Mock).mockResolvedValue({ ok: false, reason: "entry 1 is no longer in \"Review Lore\"" });
  (callExtractionModel as jest.Mock).mockResolvedValue("[rewrite] Bridge || The bridge is out.");
  await h.coordinator.runCuratorPass();
  await authorAcceptsPending(h.coordinator);
  const applied = await h.coordinator.applyAccepted();
  expect(applied).toBe(0);
  expect(h.state.proposals[0].ops[0].status).toBe("failed");
  expect(upsertWIEntry).not.toHaveBeenCalled();
});

// --- v2.3 plan 03: the discard has to be precise, or it becomes a new way to lose work. ---

control("a discarded result names which part of the world moved", async () => {
  const h = harness();
  let release!: (value: string) => void;
  (callExtractionModel as jest.Mock).mockImplementation(() => new Promise((resolve) => { release = resolve; }));
  const pending = h.coordinator.runCuratorPass();
  await Promise.resolve();
  await Promise.resolve();
  h.switchChat();
  release("[rewrite] Bridge || Old chat fact");
  const outcome = await pending;
  expect(outcome).toMatchObject({ ran: true, record: null, discarded: "chat" });
});

control("a discarded result writes nothing into the chat it landed in, not even an error", async () => {
  // Writing `lastError` after a switch marks the wrong chat's panel with a failure it never had.
  const h = harness();
  let reject!: (error: Error) => void;
  (callExtractionModel as jest.Mock).mockImplementation(() => new Promise((_resolve, no) => { reject = no; }));
  const pending = h.coordinator.runCuratorPass();
  await Promise.resolve();
  await Promise.resolve();
  h.switchChat();
  reject(new Error("the model call failed after the switch"));
  const outcome = await pending;
  expect(outcome).toMatchObject({ ran: true, discarded: "chat" });
  expect(h.state.lastError).toBeNull();
  expect(h.state.proposals).toHaveLength(0);
});

control("a pass that stays in its own chat is never discarded", async () => {
  // The failure mode of an ownership check is refusing everything; the same-chat path must survive
  // an await that takes real time.
  const h = harness();
  let release!: (value: string) => void;
  (callExtractionModel as jest.Mock).mockImplementation(() => new Promise((resolve) => { release = resolve; }));
  const pending = h.coordinator.runCuratorPass();
  await Promise.resolve();
  await Promise.resolve();
  release("[rewrite] Bridge || Same chat fact");
  const outcome = await pending;
  expect(outcome.discarded).toBeUndefined();
  expect(h.state.proposals).toHaveLength(1);
});

// --- the accepted-op write path reaches a real, shared lorebook file (2026-09-21) ---
//
// R1 closed the pass that PROPOSES. These are the two paths that WRITE: `applyAccepted` runs at a
// boundary commit, and `revertAppliedSince` runs on a rollback. Both edit a lorebook file that
// every chat using that book reads, so a stale write is not "recorded in the wrong chat" — it
// changes a file another story is reading.

const acceptedRecord = (id: string, messageId: number, content: string) => ({
  id,
  curator: "wi" as const,
  at: new Date().toISOString(),
  boundary: messageId,
  messageId,
  checkpointId: "bank",
  reason: "test",
  summary: content,
  mode: "auto" as const,
  dropped: [],
  ops: [{ op: { kind: "rewrite" as const, lorebook: "Review Lore", comment: "Bridge", text: content }, status: "accepted" as const }],
});

control("accepted ops reach their own world's lorebook", async () => {
  const h = harness();
  h.state.proposals = [acceptedRecord("p1", 10, "First")] as never;
  const applied = await h.coordinator.applyAccepted();

  expect(applied).toBe(1);
  expect(h.content).toBe("First");
});

control("a world lost during an accepted write stops the ops behind it", async () => {
  // Two accepted ops, switched after the first host write. The second must not reach the book.
  const h = harness();
  h.state.proposals = [acceptedRecord("p1", 10, "First"), acceptedRecord("p2", 11, "Second")] as never;
  let writes = 0;
  (updateWIEntryByUid as jest.Mock).mockImplementation(async () => {
    writes += 1;
    h.switchChat();
    (updateWIEntryByUid as jest.Mock).mockImplementation(async () => { writes += 1; return { ok: true, confirmed: true }; });
    return { ok: true, confirmed: true };
  });
  const applied = await h.coordinator.applyAccepted();

  expect((updateWIEntryByUid as jest.Mock).mock.calls.length).toBe(1);
  expect(applied).toBe(1);
});

control("a rollback in its own world restores every applied write", async () => {
  const h = harness();
  h.state.proposals = [
    { ...acceptedRecord("p1", 10, "First"), appliedAt: new Date().toISOString(), ops: [{ ...acceptedRecord("p1", 10, "First").ops[0], status: "applied", target: { lorebookFileId: "Review Lore", uid: 1 }, before: { content: "Original", disabled: false } }] },
    { ...acceptedRecord("p2", 11, "Second"), appliedAt: new Date().toISOString(), ops: [{ ...acceptedRecord("p2", 11, "Second").ops[0], status: "applied", target: { lorebookFileId: "Review Lore", uid: 1 }, before: { content: "Second-before", disabled: false } }] },
  ] as never;
  const reverted = await h.coordinator.revertAppliedSince(10);

  expect(reverted).toBe(2);
});

describe("V10: a revert that could not finish keeps what it needs to retry", () => {
  const applied = (content: string, before: string) => ({ ...acceptedRecord("x", 10, content).ops[0], status: "applied" as const, target: { lorebookFileId: "Review Lore", uid: 1 }, before: { content: before, disabled: false } });
  const refuseUnwritable = () => (restoreWIEntryAt as jest.Mock).mockImplementation(async (_target: unknown, image: { content: string }) => (image.content === "Unwritable" ? { ok: false, reason: "refused" } : { ok: true, confirmed: true }));

  it("a record whose other op reverted keeps its revert-failed op and that op's before-image", async () => {
    const h = harness();
    refuseUnwritable();
    h.state.proposals = [{ ...acceptedRecord("p1", 10, "Two"), appliedAt: new Date().toISOString(), ops: [applied("One", "Unwritable"), applied("Two", "Original")] }] as never;
    const reverted = await h.coordinator.revertAppliedSince(10);
    expect(reverted).toBe(1);
    const record = h.state.proposals.find((proposal) => proposal.id === "p1");
    expect(record).toBeDefined();
    expect(record!.ops).toHaveLength(1);
    expect(record!.ops[0]).toMatchObject({ status: "revert-failed", before: { content: "Unwritable" } });
  });

  it("an externally edited op stays visible instead of vanishing with its record", async () => {
    const h = harness();
    h.state.proposals = [{ ...acceptedRecord("p1", 10, "Mine"), appliedAt: new Date().toISOString(), ops: [{ ...applied("Mine", "Original"), after: { content: "Mine", disabled: false } }] }] as never;
    await h.coordinator.revertAppliedSince(10);
    expect(h.state.proposals.find((proposal) => proposal.id === "p1")?.ops[0]).toMatchObject({ status: "externally-edited" });
  });

  it("kept ops keep their declared order", async () => {
    const h = harness();
    const lapsed = (content: string) => ({ ...acceptedRecord("x", 10, content).ops[0], status: "rejected" as const });
    h.state.proposals = [{ ...acceptedRecord("p1", 10, "c"), appliedAt: new Date().toISOString(), ops: [lapsed("a"), lapsed("b"), applied("c", "Original"), { ...applied("d", "Unwritable") }] }] as never;
    refuseUnwritable();
    await h.coordinator.revertAppliedSince(10);
    const ops = h.state.proposals.find((proposal) => proposal.id === "p1")!.ops.map((entry) => (entry.op as { text: string }).text);
    expect(ops).toEqual(["a", "b", "d"]);
  });

  it("control: a record whose every write reverted is removed", async () => {
    const h = harness();
    h.state.proposals = [{ ...acceptedRecord("p1", 10, "One"), appliedAt: new Date().toISOString(), ops: [applied("One", "Original")] }] as never;
    expect(await h.coordinator.revertAppliedSince(10)).toBe(1);
    expect(h.state.proposals.find((proposal) => proposal.id === "p1")).toBeUndefined();
  });
});

describe("V10: a revert addresses the entry by its recorded uid", () => {
  const writeOnce = async (h: ReturnType<typeof harness>) => {
    (callExtractionModel as jest.Mock).mockResolvedValue("[rewrite] Bridge || First");
    await h.coordinator.runCuratorPass();
    await authorAcceptsPending(h.coordinator);
    await h.coordinator.applyAccepted();
    expect(h.content).toBe("First");
  };

  it("records the entry uid at the write edge", async () => {
    const h = harness();
    await writeOnce(h);
    expect(h.state.proposals[0].ops[0].target).toMatchObject({ uid: 1 });
  });

  it("an entry the author renamed after the write is still reverted", async () => {
    const h = harness();
    await writeOnce(h);
    h.rename("The old bridge");
    expect(await h.coordinator.revertAppliedSince(10)).toBe(1);
    expect(h.content).toBe("Original");
    expect(h.state.proposals).toEqual([]);
  });

  it("an entry renamed into a checkpoint-gated one is left alone and kept", async () => {
    const h = harness();
    await writeOnce(h);
    h.rename("Gated gate");
    expect(await h.coordinator.revertAppliedSince(10)).toBe(0);
    expect(h.content).toBe("First");
    expect(h.state.proposals[0].ops[0]).toMatchObject({ status: "externally-edited" });
  });

  it("a uid restore the host refused is kept as revert-failed with its before-image", async () => {
    const h = harness();
    await writeOnce(h);
    (restoreWIEntryAt as jest.Mock).mockResolvedValueOnce({ ok: false, reason: "the server does not hold the restored entry" });
    expect(await h.coordinator.revertAppliedSince(10)).toBe(0);
    expect(h.content).toBe("First");
    expect(h.state.proposals[0].ops[0]).toMatchObject({ status: "revert-failed", before: { content: "Original" } });
  });

  it("a write recorded without a uid is refused, never reverted by its name", async () => {
    const h = harness({ uidKnown: false });
    await upsertWIEntry("Review Lore", "Bridge", "First");
    const unaddressed = acceptedRecord("p1", 10, "First");
    h.state.proposals = [{ ...unaddressed, appliedAt: new Date().toISOString(), ops: [{ ...unaddressed.ops[0], status: "applied", before: { content: "Original", disabled: false }, after: { content: "First", disabled: false } }] }] as never;
    (upsertWIEntry as jest.Mock).mockClear();
    expect(await h.coordinator.revertAppliedSince(10)).toBe(0);
    expect(h.content).toBe("First");
    expect(h.state.proposals[0].ops[0]).toMatchObject({ status: "revert-failed", message: expect.stringContaining("recorded without a uid; not reverted") });
    expect(restoreWIEntryAt).not.toHaveBeenCalled();
    expect(upsertWIEntry).not.toHaveBeenCalled();
  });

  it("control: the same write recorded with its uid is reverted", async () => {
    const h = harness();
    const addressed = acceptedRecord("p1", 10, "First");
    h.state.proposals = [{ ...addressed, appliedAt: new Date().toISOString(), ops: [{ ...addressed.ops[0], status: "applied", target: { lorebookFileId: "Review Lore", uid: 1 }, before: { content: "Original", disabled: false }, after: { content: "Original", disabled: false } }] }] as never;
    expect(await h.coordinator.revertAppliedSince(10)).toBe(1);
    expect(h.content).toBe("Original");
  });
});

control("a rollback that outlives its world stops restoring pre-write content", async () => {
  const h = harness();
  h.state.proposals = [
    { ...acceptedRecord("p1", 10, "First"), appliedAt: new Date().toISOString(), ops: [{ ...acceptedRecord("p1", 10, "First").ops[0], status: "applied", target: { lorebookFileId: "Review Lore", uid: 1 }, before: { content: "Original", disabled: false } }] },
    { ...acceptedRecord("p2", 11, "Second"), appliedAt: new Date().toISOString(), ops: [{ ...acceptedRecord("p2", 11, "Second").ops[0], status: "applied", target: { lorebookFileId: "Review Lore", uid: 1 }, before: { content: "Second-before", disabled: false } }] },
  ] as never;
  (restoreWIEntryAt as jest.Mock).mockImplementation(async () => { h.switchChat(); return { ok: true, confirmed: true }; });
  const reverted = await h.coordinator.revertAppliedSince(10);

  expect((restoreWIEntryAt as jest.Mock).mock.calls.length).toBe(1);
  expect(reverted).toBe(1);
});

control("a world lost during the LAST accepted write does not file the result here", async () => {
  // Nothing follows the last op in the loop, so this is the case the per-op check cannot reach:
  // without a check after the loop, the old chat's proposal records are patched into the new chat.
  const h = harness();
  h.state.proposals = [acceptedRecord("p1", 10, "First")] as never;
  (updateWIEntryByUid as jest.Mock).mockImplementation(async () => { h.switchChat(); return { ok: true, confirmed: true }; });
  await h.coordinator.applyAccepted();

  expect(h.state.proposals).toEqual([]);
});

control("a warden note whose world moved is not recorded", async () => {
  // The reply-text comparison already catches an edit. It does not catch a chat switch that lands on
  // a message with the same index and the same text — and a note filed in the wrong chat is injected
  // into that chat's next prompt.
  const h = harness();
  h.state.settings = { ...h.state.settings, wardenEnabled: true, wardenAcceptMode: "review" };
  chatRef.current = [{ name: "Corin", mes: "The gate is open.", gen_started: "2026-12-11T10:00:00.000Z", gen_finished: "2026-12-11T10:00:05.000Z" }];
  wardenFacts.current = ["Corin owes a debt"];
  let release!: (value: { facts: string[]; text: string }) => void;
  wardenGate.check = () => new Promise((resolve) => { release = resolve; });

  const pending = h.coordinator.runWardenPass(0);
  await Promise.resolve();
  h.switchChat();
  release({ facts: ["Corin owes a debt"], text: "Corin said the gate was open." });
  const recorded = await pending;

  expect(recorded).toBe(false);
  expect(h.state.proposals).toEqual([]);
});

control("a warden note in its own world is recorded", async () => {
  const h = harness();
  h.state.settings = { ...h.state.settings, wardenEnabled: true, wardenAcceptMode: "review" };
  chatRef.current = [{ name: "Corin", mes: "The gate is open.", gen_started: "2026-12-11T10:00:00.000Z", gen_finished: "2026-12-11T10:00:05.000Z" }];
  wardenFacts.current = ["Corin owes a debt"];
  wardenGate.check = async () => ({ facts: ["Corin owes a debt"], text: "Corin said the gate was open." });

  const recorded = await h.coordinator.runWardenPass(0);

  expect(recorded).toBe(true);
  expect(h.state.proposals).toHaveLength(1);
});

describe("V3: a curator pass holds the coordinator only while its own chat is open", () => {
  it("a slow pass started in another chat does not block this chat's pass", async () => {
    const h = harness();
    let release!: (value: string) => void;
    (callExtractionModel as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const slow = h.coordinator.runCuratorPass();
    await Promise.resolve();
    await Promise.resolve();
    h.switchChat();
    (callExtractionModel as jest.Mock).mockResolvedValueOnce("[rewrite] Bridge || New chat fact");
    const here = await h.coordinator.runCuratorPass();
    expect(here.skipped).toBeUndefined();
    expect(here.ran).toBe(true);
    release("[rewrite] Bridge || Old chat fact");
    expect((await slow).discarded).toBeDefined();
  });

  it("control: a second pass in the SAME chat still waits for the first", async () => {
    const h = harness();
    let release!: (value: string) => void;
    (callExtractionModel as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const slow = h.coordinator.runCuratorPass();
    await Promise.resolve();
    await Promise.resolve();
    expect((await h.coordinator.runCuratorPass()).skipped).toBe("in-flight");
    expect(h.coordinator.dueForRun()).toBe(false);
    release("[rewrite] Bridge || Same chat");
    await slow;
  });

  it("the old pass finishing does not release the NEW pass's hold", async () => {
    const h = harness();
    let releaseOld!: (value: string) => void;
    let releaseNew!: (value: string) => void;
    (callExtractionModel as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => { releaseOld = resolve; }));
    const old = h.coordinator.runCuratorPass();
    await Promise.resolve();
    await Promise.resolve();
    h.switchChat();
    (callExtractionModel as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => { releaseNew = resolve; }));
    const current = h.coordinator.runCuratorPass();
    await Promise.resolve();
    await Promise.resolve();
    releaseOld("[rewrite] Bridge || Old");
    await old;
    expect((await h.coordinator.runCuratorPass()).skipped).toBe("in-flight");
    releaseNew("[rewrite] Bridge || New");
    await current;
  });
});

describe("v2.4 plan 04 T7: the warden reads the cleaned reply", () => {
  it("judges the text the player saw, not a hidden tracker block", async () => {
    const h = harness();
    h.state.settings = { ...h.state.settings, wardenEnabled: true, wardenAcceptMode: "review" };
    chatRef.current = [{ name: "Corin", is_user: false, gen_started: "2026-12-11T10:00:00.000Z", gen_finished: "2026-12-11T10:00:05.000Z", mes: "The gate is open.<div style=\"display:none\">debt: paid</div>" }];
    wardenFacts.current = ["Corin owes a debt"];
    const seen: string[] = [];
    wardenGate.check = async (reply) => { seen.push(reply.text); return null; };
    await h.coordinator.runWardenPass(0);
    expect(seen).toEqual(["The gate is open."]);
  });

  it("does not judge a foreign post at the reply's id", async () => {
    const h = harness();
    h.state.settings = { ...h.state.settings, wardenEnabled: true, wardenAcceptMode: "review" };
    chatRef.current = [{ name: "Corin", is_user: false, is_thoughts: true, owner_extension: "st-stepped-thinking", mes: "Corin plans to lie about the debt." }];
    wardenFacts.current = ["Corin owes a debt"];
    const seen: string[] = [];
    wardenGate.check = async (reply) => { seen.push(reply.text); return null; };
    expect(await h.coordinator.runWardenPass(0)).toBe(false);
    expect(seen).toEqual([]);
  });
});
