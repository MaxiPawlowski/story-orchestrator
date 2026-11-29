import { buildPairRequest, defaultJudgeSettings, type JudgeResponse, type JudgeTransport } from "@judge/index";
import type { JudgeDriftOffer, JudgeDriftSample } from "@judge/drift";
import { JudgeDriftSampler } from "@judge/driftSample";
import { JudgeRuntime } from "./judge";
import { judgeDriftSink, sampleJudgeDrift, type JudgeDriftHostDeps } from "./judgeDriftHost";
import { mintToken, type RunOwnership } from "./runToken";
import { testOwnership } from "../../test/findings/testOwnership";

const answered: JudgeResponse = { model: "model-x", answers: { same_thing: { type: "noul", noul: 0.9 } } };

const runtimeWith = (transport: JudgeTransport) => {
  const offers: JudgeDriftOffer[] = [];
  const runtime = new JudgeRuntime({
    getSettings: () => ({ ...defaultJudgeSettings(), enabled: true }), transport, status: async () => ({ configured: true }), record: () => undefined,
    context: () => ({ boundary: 4, messageId: 7 }), ownership: testOwnership(), now: () => 1000, drift: (offer) => offers.push(offer),
  });
  return { runtime, offers };
};

const ownershipOf = (chatId: string, lapsed = false): RunOwnership => ({
  mint: () => mintToken({ chatId, storyId: "s", storyHash: "h", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null }),
  check: () => (lapsed ? { ok: false, reason: "chat", detail: "moved" } : { ok: true }),
});

const offer = (chatId = "test-chat"): JudgeDriftOffer => ({
  chatId, at: "2026-11-29T00:00:00.000Z", boundary: 1, messageId: 2, use: "scene", model: "model-x", latencyMs: 10,
  request: { state: { line: "Beta waits" }, questions: { q: { type: "noul", instructions: "Is Beta waiting?" } } }, answers: { q: { type: "noul", noul: 0.7 } },
});

const hostWith = (over: Partial<JudgeDriftHostDeps> = {}) => {
  const stored: Array<JudgeDriftSample | "too-large"> = [];
  const sampler = new JudgeDriftSampler({ rate: 1 });
  const deps: JudgeDriftHostDeps = { on: () => true, ownership: ownershipOf("test-chat"), store: (sample) => stored.push(sample), decide: async (input) => sampler.offer(input), ...over };
  return { deps, stored };
};

describe("judge drift sampling in the runtime (v3.0 73 W-H)", () => {
  it("offers an answered call with the request it sent, the use, model and latency", async () => {
    const env = runtimeWith(async () => answered);
    const request = buildPairRequest("Alpha left", "Alpha went away");
    await env.runtime.ask("memoryPairs", request);
    expect(env.offers).toHaveLength(1);
    expect(env.offers[0]).toMatchObject({ chatId: "test-chat", use: "memoryPairs", model: "model-x", boundary: 4, messageId: 7, request, answers: answered.answers });
  });

  it("offers neither a cache hit nor a failed call", async () => {
    const env = runtimeWith(async () => answered);
    const request = buildPairRequest("Alpha left", "Alpha went away");
    await env.runtime.ask("memoryPairs", request);
    await env.runtime.ask("memoryPairs", request);
    const failing = runtimeWith(async () => { throw new Error("down"); });
    await failing.runtime.ask("memoryPairs", request);
    expect(env.offers).toHaveLength(1);
    expect(failing.offers).toHaveLength(0);
  });

  it("the sink stores nothing while the switch is off and runs after the call, never inside it", async () => {
    const deferred: Array<() => void> = [];
    const off = hostWith({ on: () => false, defer: (run) => deferred.push(run) });
    judgeDriftSink(off.deps)(offer());
    expect(deferred).toHaveLength(0);
    const on = hostWith({ defer: (run) => deferred.push(run) });
    judgeDriftSink(on.deps)(offer());
    expect(on.stored).toHaveLength(0);
    deferred.forEach((run) => run());
    await new Promise((done) => setTimeout(done, 0));
    expect(on.stored).toHaveLength(1);
  });

  it("a sample asked in another chat, or whose chat moved while it was built, is not stored", async () => {
    const elsewhere = hostWith();
    expect(await sampleJudgeDrift(elsewhere.deps, offer("other-chat"))).toBe("moved");
    const lapsed = hostWith({ ownership: ownershipOf("test-chat", true) });
    expect(await sampleJudgeDrift(lapsed.deps, offer())).toBe("moved");
    expect([...elsewhere.stored, ...lapsed.stored]).toHaveLength(0);
    const kept = hostWith();
    await sampleJudgeDrift(kept.deps, offer());
    expect(kept.stored).toHaveLength(1);
  });
});
