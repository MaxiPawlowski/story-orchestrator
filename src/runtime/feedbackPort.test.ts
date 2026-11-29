import { FeedbackPort, type FeedbackPortDeps } from "./feedbackPort";
import { FEEDBACK_IMPL } from "./feedback/recorder";
import { feedbackSummary, type FeedbackLedger, type FeedbackRow } from "./feedback/ledger";
import type { RunToken, TokenCheck } from "./runToken";
import { buildSessionJournal } from "./journal";

const TOKEN: RunToken = { chatId: "chat-a", storyId: "story-a", storyHash: "h", sessionEpoch: 1, window: null, windowRevision: 0 };

const harness = (overrides: Partial<FeedbackPortDeps> = {}) => {
  const chat: Array<Record<string, unknown>> = [];
  const state: { ledger: FeedbackLedger | undefined; check: TokenCheck; on: boolean } = { ledger: undefined, check: { ok: true }, on: true };
  const deferred: Array<() => void> = [];
  const deps: FeedbackPortDeps = {
    on: () => state.on,
    ownership: { mint: () => TOKEN, check: () => state.check },
    chatId: () => "chat-a",
    chat: () => chat,
    turn: () => ({ turnId: "chat-a:0:0.abc" }),
    place: () => ({ boundary: 3, checkpoint: "cp-two", storyId: "story-a", route: "textgenerationwebui/Model X" }),
    settings: () => ({ memory: { promises: false } }),
    store: (change) => { state.ledger = change(state.ledger); },
    traceDump: () => ({
      turns: [{ turnId: "chat-a:0:0.abc", chatId: "chat-a", messageId: 0, startedAt: 1000 }],
      spans: [{ spanId: "s1", turnId: "chat-a:0:0.abc", chatId: "chat-a", kind: "reply", name: "Member A", startedAt: 1100, endedAt: 1900, ms: 800, tokens: { input: null, output: null }, outcome: "ok" }],
    }),
    captures: () => [{ at: "x", boundary: 3, messageId: 1, reason: "generation", blocks: [{ key: "story_k", depth: 4, content: "block" }] }],
    defer: (run) => { deferred.push(run); },
    impl: () => Promise.resolve(FEEDBACK_IMPL),
    ...overrides,
  };
  const flush = async () => {
    while (deferred.length) (deferred.shift() as () => void)();
    for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
  };
  return { port: new FeedbackPort(deps), chat, state, flush };
};

describe("FeedbackPort", () => {
  it("records a reply, then an edit with its changed share and the reply's turn", async () => {
    const { port, chat, state, flush } = harness();
    chat.push({ is_user: true, mes: "hello" }, { name: "Member A", mes: "one two three four", swipes: ["one two three four"], swipe_id: 0 });
    port.reply(1);
    chat[1].mes = "one two three FIVE";
    port.mutation("edit", 1, { from: 1 });
    await flush();
    expect(state.ledger?.rows.map((row) => row.kind)).toEqual(["reply", "edit"]);
    const edit = state.ledger?.rows[1];
    expect(edit).toMatchObject({ editor: "player", line: "reply", share: 0.25, turnId: "chat-a:0:0.abc", checkpoint: "cp-two", boundary: 3 });
    expect(state.ledger?.settings[edit?.settings ?? ""]).toEqual(["memory.promises"]);
  });

  it("records swipes, the kept swipe at the next send, deletes and player generations", async () => {
    const { port, chat, state, flush } = harness();
    chat.push({ is_user: true, mes: "hi" }, { name: "Member A", mes: "b", swipes: ["a", "b", "c"], swipe_id: 1 }, { is_user: true, mes: "next" });
    port.mutation("swipe", 1, { from: 1, browse: true });
    port.sent(2);
    port.mutation("delete", 2, { from: 2, count: 1 });
    port.generation("empty-send");
    port.generation("regenerate");
    await flush();
    expect(state.ledger?.rows.map((row) => row.kind)).toEqual(["swipe", "kept", "delete", "empty-send", "regenerate"]);
    expect(state.ledger?.rows[0]).toMatchObject({ swipe: 1, swipes: 3, generated: false });
    expect(state.ledger?.rows[1]).toMatchObject({ messageId: 1, swipe: 1, swipes: 3 });
    expect(state.ledger?.rows[2]).toMatchObject({ count: 1, messageId: 2 });
  });

  it("C39: a swipe or delete made by our own recovery is tagged automatic, once, within the mark window", async () => {
    let now = 1000;
    const { port, chat, state, flush } = harness({ now: () => now });
    chat.push({ is_user: true, mes: "hi" }, { name: "Member A", mes: "new reply", swipes: ["", "new reply"], swipe_id: 1 });
    port.expectAutomatic("swipe", 1);
    port.mutation("swipe", 1, { from: 1 });
    port.mutation("swipe", 1, { from: 1 });
    port.expectAutomatic("delete", 1);
    port.mutation("delete", 1, { from: 1, count: 1 });
    port.expectAutomatic("swipe", 1);
    now += 20000;
    chat.push({ name: "Member A", mes: "again", swipes: ["again", "x"], swipe_id: 1 });
    port.mutation("swipe", 1, { from: 1 });
    await flush();
    expect(state.ledger?.rows.map((row) => [row.kind, row.by ?? null])).toEqual([["swipe", "auto"], ["swipe", null], ["delete", "auto"], ["swipe", null]]);
    expect(feedbackSummary(state.ledger?.rows[0] as FeedbackRow)).toBe("an empty reply was asked for again automatically");
    expect(feedbackSummary(state.ledger?.rows[1] as FeedbackRow)).toBe("swiped for a new reply");
  });

  it("keeps a row across a revision move but drops it after a chat change, and records nothing while off", async () => {
    const moved = harness();
    moved.chat.push({ name: "Member A", mes: "x" });
    moved.port.reply(0);
    moved.state.check = { ok: false, reason: "revision", detail: "edited" };
    await moved.flush();
    expect(moved.state.ledger?.rows).toHaveLength(1);
    const left = harness();
    left.chat.push({ name: "Member A", mes: "x" });
    left.port.reply(0);
    left.state.check = { ok: false, reason: "chat", detail: "another chat" };
    await left.flush();
    expect(left.state.ledger).toBeUndefined();
    const off = harness();
    off.state.on = false;
    off.chat.push({ name: "Member A", mes: "x" });
    off.port.reply(0);
    await off.flush();
    expect(off.state.ledger).toBeUndefined();
  });

  it("freezes a flagged turn as a case with its trace and story blocks", async () => {
    const { port, chat, state } = harness();
    chat.push({ is_user: true, mes: "hi" }, { name: "Member A", mes: "reply" });
    await port.flag("odd reply", "author");
    expect(state.ledger?.rows).toHaveLength(1);
    const [flagged] = state.ledger?.cases ?? [];
    expect(flagged).toMatchObject({ by: "author", note: "odd reply", turnId: "chat-a:0:0.abc", storyId: "story-a", checkpoint: "cp-two", off: ["memory.promises"] });
    expect(state.ledger?.rows[0]).toMatchObject({ caseId: flagged.id, by: "author" });
    expect((flagged.trace as { spans: unknown[] }).spans).toHaveLength(1);
    expect(flagged.storyBlocks).toHaveLength(1);
  });

  it("feeds the session journal as feedback events with the off list", async () => {
    const { port, chat, state, flush } = harness();
    chat.push({ name: "Member A", mes: "x" });
    port.reply(0);
    await flush();
    const events = buildSessionJournal({ records: [], boundaryLog: [], audits: [], reconciliationEvents: [], payloadCaptures: [], talkDecisions: [], feedback: state.ledger });
    expect(events).toEqual([expect.objectContaining({ kind: "feedback", turnId: "chat-a:0:0.abc", summary: "reply from Member A", detail: expect.objectContaining({ off: ["memory.promises"] }) })]);
  });
});
