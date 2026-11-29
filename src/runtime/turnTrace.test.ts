import { TraceRing, parseTurnId, toSpan, turnIdOf, turnRevision, NO_PLAYER_LINE, TRACE_SPAN_LIMIT, type TraceSpan } from "./turnTrace";
import { TraceLog } from "./traceLog";
import { criticalPath, exportTrace, summarizeTurn, turnTotals } from "./turnTraceView";
import { traceLog } from "./traceLog";
import { traceMethods } from "./tracedWork";

const span = (spanId: string, turnId: string | null, from: number, to: number, extra: Partial<TraceSpan> = {}): TraceSpan =>
  toSpan({ spanId, turnId, chatId: "chat-a", kind: "judge", name: "x", startedAt: from, endedAt: to, outcome: "ok", ...extra });

describe("turnId", () => {
  it("is chat, player message and revision, and parses back even when the chat id holds a colon", () => {
    const revision = turnRevision({ mes: "I open the gate.", swipe_id: 0 });
    const id = turnIdOf({ chatId: "Group - 2026-11-29@12h30m: draft", messageId: 14, revision });
    expect(id).toBe(`Group - 2026-11-29@12h30m: draft:14:${revision}`);
    expect(parseTurnId(id)).toEqual({ chatId: "Group - 2026-11-29@12h30m: draft", messageId: 14, revision });
  });

  it("changes with the player's text and swipe, not with anything else", () => {
    expect(turnRevision({ mes: "a" })).toBe(turnRevision({ mes: "a", swipe_id: 0 }));
    expect(turnRevision({ mes: "a" })).not.toBe(turnRevision({ mes: "b" }));
    expect(turnRevision({ mes: "a", swipe_id: 1 })).not.toBe(turnRevision({ mes: "a" }));
  });

  it("refuses a string that is not a turn id", () => {
    expect(parseTurnId("nothing")).toBeNull();
    expect(parseTurnId("chat:x:rev")).toBeNull();
  });

  it("work with no player line carries null and a cause", () => {
    const log = new TraceLog();
    log.attach(() => "chat-a");
    expect(log.turnFor()).toEqual({ turnId: null, cause: NO_PLAYER_LINE });
    const turnId = log.playerSent("chat-a", 3, { mes: "hello" }, 1000);
    expect(log.turnFor()).toEqual({ turnId });
    expect(log.turnFor("chat-b")).toEqual({ turnId: null, cause: NO_PLAYER_LINE });
    expect(log.turnFor("chat-a", "author")).toEqual({ turnId: null, cause: "author" });
  });
});

describe("trace ring", () => {
  it("keeps only the newest spans past its cap", () => {
    const ring = new TraceRing(3, 10);
    for (let index = 0; index < 5; index += 1) ring.add(span(`s${index}`, "t", index, index + 1));
    expect(ring.all().spans.map((entry) => entry.spanId)).toEqual(["s2", "s3", "s4"]);
    expect(TRACE_SPAN_LIMIT).toBe(2000);
  });

  it("projects the last turns with their spans and counts untraced work", () => {
    const ring = new TraceRing();
    ["t1", "t2", "t3"].forEach((turnId, index) => ring.mark({ turnId, chatId: "chat-a", messageId: index, startedAt: index * 100 }));
    ring.mark({ turnId: "t3", chatId: "chat-a", messageId: 2, startedAt: 999 });
    ring.add(span("a", "t1", 0, 1));
    ring.add(span("b", "t3", 200, 250));
    ring.add(span("c", null, 210, 220));
    const view = ring.project(2);
    expect(view.turns.map((turn) => [turn.turnId, turn.startedAt, turn.spans.map((entry) => entry.spanId)])).toEqual([["t2", 100, []], ["t3", 200, ["b"]]]);
    expect(view.untraced).toBe(1);
  });

  it("nests a span opened inside another under it, and stamps the turn at open time", () => {
    const log = new TraceLog();
    log.attach(() => "chat-a");
    const turnId = log.playerSent("chat-a", 4, { mes: "go" }, 0);
    const outer = log.begin({ kind: "boundary-work", name: "boundary 2", startedAt: 10 });
    const inner = log.begin({ kind: "boundary-work", name: "inner", parent: outer.spanId, startedAt: 11 });
    const seenParent = log.within(inner.spanId, () => log.parentNow());
    log.playerSent("chat-a", 6, { mes: "next" }, 20);
    const closed = inner.end({ outcome: "ok", endedAt: 12 });
    outer.end({ outcome: "ok", endedAt: 13 });
    expect(seenParent).toBe(inner.spanId);
    expect(log.parentNow()).toBeUndefined();
    expect(closed).toMatchObject({ turnId, parent: outer.spanId, ms: 1, chatId: "chat-a" });
    expect(log.dump("chat-a").spans.map((entry) => entry.name)).toEqual(["inner", "boundary 2"]);
  });

  it("never reports a negative duration", () => {
    expect(span("x", "t", 50, 40).ms).toBe(0);
  });
});

describe("turn summary", () => {
  const turn = {
    turnId: "t", chatId: "chat-a", messageId: 1, startedAt: 0,
    spans: [
      span("j1", "t", 10, 400, { tokens: { input: 100, output: 2 } }),
      span("j2", "t", 20, 100),
      span("m1", "t", 410, 1000, { kind: "model-call", tokens: { input: 50, output: 5 } }),
      span("b", "t", 1000, 1001, { kind: "boundary-work" }),
      span("b1", "t", 1000, 1001, { kind: "boundary-work", parent: "b" }),
      span("r1", "t", 1010, 3000, { kind: "reply", firstTokenMs: 500 }),
      span("r2", "t", 3010, 5000, { kind: "reply" }),
    ],
  };

  it("walks the critical path back from the last reply", () => {
    expect(criticalPath(turn).map((entry) => entry.spanId)).toEqual(["j1", "m1", "b1", "r1", "r2"]);
  });

  it("counts calls, tokens, time to first reply and critical-path share", () => {
    expect(turnTotals(turn)).toEqual({ wallMs: 5000, firstReplyMs: 1510, replies: 2, judgeCalls: 2, modelCalls: 1, tokens: { input: 150, output: 7, unknown: 1 } });
    const summary = summarizeTurn(turn);
    expect(summary.criticalMs).toBe(390 + 590 + 1 + 1990 + 1990);
    expect(summary.share.reply).toBeCloseTo(3980 / 5000);
    expect(summary.share.untraced).toBeCloseTo(1 - 4961 / 5000);
  });

  it("exports one turn or all, with the untraced spans only in the full export", () => {
    const dump = { turns: [{ turnId: "t", chatId: "chat-a", messageId: 1, startedAt: 0 }], spans: [...turn.spans, span("u", null, 0, 1)] };
    const all = exportTrace(dump, "chat-a");
    expect(all.turns[0].summary.replies).toBe(2);
    expect(all.untraced.map((entry) => entry.spanId)).toEqual(["u"]);
    expect(exportTrace(dump, "chat-a", "t").untraced).toEqual([]);
    expect(exportTrace(dump, "chat-a", "missing").turns).toEqual([]);
  });
});

describe("traced methods", () => {
  it("wraps async methods in spans named by the method, with a refused result and a throw told apart", async () => {
    traceLog.attach(() => "trace-methods");
    const target = traceMethods({
      applyCheckpoint: async () => ({ ok: true }),
      fireNpcReplies: async () => ({ ok: false, reason: "no" }),
      restoreFor: async () => { throw new Error("boom"); },
    }, "effect", ["applyCheckpoint", "fireNpcReplies", "restoreFor"]);
    await expect(target.applyCheckpoint()).resolves.toEqual({ ok: true });
    await target.fireNpcReplies();
    await expect(target.restoreFor()).rejects.toThrow("boom");
    expect(traceLog.dump("trace-methods").spans.map((entry) => [entry.kind, entry.name, entry.outcome])).toEqual([
      ["effect", "applyCheckpoint", "ok"], ["effect", "fireNpcReplies", "refused"], ["effect", "restoreFor", "error"],
    ]);
  });
});
