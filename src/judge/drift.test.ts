import {
  appendJudgeDrift, driftHash, driftKey, driftPicked, dropJudgeDriftAfter, JUDGE_DRIFT_QUEUE_LIMIT, sanitizeJudgeDrift,
  type JudgeDriftOffer, type JudgeDriftSample,
} from "./drift";
import { JudgeDriftSampler } from "./driftSample";
import { dropJudgeCallsAfter, sanitizeJudgeRuntime, sanitizeJudgeSettings, defaultJudgeSettings } from "./settings";

const offer = (index: number, over: Partial<JudgeDriftOffer> = {}): JudgeDriftOffer => ({
  chatId: "chat-a", at: "2026-11-29T00:00:00.000Z", boundary: index, messageId: index, use: "scene", model: "model-x", latencyMs: 200,
  request: { state: { line: `Alpha speaks ${String(index)}` }, questions: { moved: { type: "noul", instructions: "Did the scene move?" } } },
  answers: { moved: { type: "noul", noul: 0.8 } },
  ...over,
});

const sample = (messageId: number, key = `k${String(messageId)}`): JudgeDriftSample => ({
  key, at: "2026-11-29T00:00:00.000Z", boundary: messageId, messageId, use: "scene", model: "model-x", latencyMs: 1,
  request: { state: {}, questions: {} }, answers: {},
});

describe("judge drift sampling (v3.0 73 W-H)", () => {
  it("picks by a seeded hash: the same call is always picked or always skipped", () => {
    const key = driftKey(offer(3), "{}");
    expect(driftPicked(key, 0.5)).toBe(driftPicked(key, 0.5));
    expect(driftHash("abc")).toBe(driftHash("abc"));
    expect(driftPicked(key, 0)).toBe(false);
    expect(driftPicked(key, 1)).toBe(true);
  });

  it("takes about the configured share of calls", () => {
    const picked = Array.from({ length: 10_000 }, (_, index) => driftKey(offer(index), `req-${String(index)}`)).filter((key) => driftPicked(key, 0.03)).length;
    expect(picked).toBeGreaterThan(200);
    expect(picked).toBeLessThan(400);
  });

  it("keeps a detached copy of the request without the model field, and stops at the session cap", () => {
    const sampler = new JudgeDriftSampler({ rate: 1, sessionCap: 2 });
    const first = offer(1, { request: { ...offer(1).request, model: "requested" } });
    const kept = sampler.offer(first);
    if (typeof kept === "string") throw new Error(kept);
    expect(kept.request).toEqual({ state: first.request.state, questions: first.request.questions });
    (first.request.state as Record<string, unknown>).line = "changed";
    expect(kept.request.state.line).toBe("Alpha speaks 1");
    expect(typeof sampler.offer(offer(2))).toBe("object");
    expect(sampler.offer(offer(3))).toBe("capped");
    expect(sampler.takenThisSession()).toBe(2);
  });

  it("takes at most the per-use cap from one use", () => {
    const sampler = new JudgeDriftSampler({ rate: 1, sessionCap: 10, useCap: 2 });
    expect([1, 2, 3].map((index) => typeof sampler.offer(offer(index)))).toEqual(["object", "object", "string"]);
    expect(typeof sampler.offer(offer(4, { use: "lore" }))).toBe("object");
  });

  it("refuses an oversized request, the probe and a call with no chat, none of which spend the cap", () => {
    const sampler = new JudgeDriftSampler({ rate: 1, sessionCap: 1, requestChars: 50 });
    expect(sampler.offer(offer(1, { request: { state: { line: "x".repeat(80) }, questions: {} } }))).toBe("too-large");
    expect(sampler.offer(offer(2, { use: "probe" }))).toBe("skip");
    expect(sampler.offer(offer(3, { chatId: null }))).toBe("skip");
    expect(sampler.takenThisSession()).toBe(0);
  });

  it("control: at rate 0 nothing is kept", () => {
    const sampler = new JudgeDriftSampler({ rate: 0 });
    expect(Array.from({ length: 50 }, (_, index) => sampler.offer(offer(index))).every((decision) => decision === "skip")).toBe(true);
  });

  it("the queue is a ring without duplicates and counts oversized picks", () => {
    let queue = appendJudgeDrift(undefined, sample(1));
    queue = appendJudgeDrift(queue, sample(1));
    queue = appendJudgeDrift(queue, "too-large");
    expect(queue.samples).toHaveLength(1);
    expect(queue.tooLarge).toBe(1);
    for (let index = 2; index < JUDGE_DRIFT_QUEUE_LIMIT + 10; index += 1) queue = appendJudgeDrift(queue, sample(index));
    expect(queue.samples).toHaveLength(JUDGE_DRIFT_QUEUE_LIMIT);
    expect(queue.samples[0].messageId).toBe(10);
  });

  it("rollback drops samples at or after the message, like the call ring", () => {
    const queue = { samples: [sample(1), sample(5), sample(9)], tooLarge: 2 };
    expect(dropJudgeDriftAfter(queue, 5).samples.map((entry) => entry.messageId)).toEqual([1]);
    const state = dropJudgeCallsAfter({ calls: [], scene: null, meter: { calls: 0, cachedCalls: 0, inputTokens: 0, outputTokens: 0, cost: 0 }, drift: queue }, 5);
    expect(state.drift).toEqual({ samples: [sample(1)], tooLarge: 2 });
    expect(dropJudgeCallsAfter({ calls: [], scene: null, meter: state.meter }, 5)).not.toHaveProperty("drift");
  });

  it("the stored queue is sanitized and absent stays absent", () => {
    expect(sanitizeJudgeDrift(null)).toBeUndefined();
    expect(sanitizeJudgeDrift({ samples: [sample(1), { key: 3 }], tooLarge: -1 })).toEqual({ samples: [sample(1)], tooLarge: 0 });
    expect(sanitizeJudgeRuntime({ calls: [] })).not.toHaveProperty("drift");
    expect(sanitizeJudgeRuntime({ calls: [], drift: { samples: [sample(2)], tooLarge: 1 } }).drift?.samples).toHaveLength(1);
  });

  it("the switch is on by default and survives sanitizing", () => {
    expect(defaultJudgeSettings().driftSample).toBe(true);
    expect(sanitizeJudgeSettings({ driftSample: false }).driftSample).toBe(false);
    expect(sanitizeJudgeSettings({ driftSample: "no" }).driftSample).toBe(true);
  });
});
