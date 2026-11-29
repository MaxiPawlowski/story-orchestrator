import { defaultJudgeSettings, type JudgeCallRecord, type JudgeResponse } from "@judge/index";
import { JudgeRuntime } from "./judge";
import { traceLog } from "./traceLog";
import { NO_PLAYER_LINE } from "./turnTrace";
import { testOwnership } from "../../test/findings/testOwnership";

const answer: JudgeResponse = { model: "jev-1.13.0", answers: { q: { type: "noul", noul: 0.2 } }, usage: { input_tokens: 120, output_tokens: 3 } };

const setup = () => {
  const records: JudgeCallRecord[] = [];
  const clock = { now: 5_000 };
  const runtime = new JudgeRuntime({
    ownership: testOwnership(),
    getSettings: () => ({ ...defaultJudgeSettings(), enabled: true }),
    transport: async () => { clock.now += 40; return answer; },
    status: async () => ({ configured: true }),
    record: (record) => records.push(record),
    context: () => ({ boundary: 2, messageId: 9 }),
    now: () => clock.now,
  });
  return { runtime, records };
};

const request = { state: { text: "The gate is shut." }, questions: { q: { type: "noul" as const, instructions: "Is the gate shut?" } } };

describe("judge calls carry the turn they serve (W-C)", () => {
  afterEach(() => traceLog.attach(() => null)());

  it("a call before any player line records turnId null with a cause", async () => {
    traceLog.attach(() => "trace-chat-a");
    const { runtime, records } = setup();
    await runtime.ask("trace-test", request);
    expect(records[0]).toMatchObject({ turnId: null, cause: NO_PLAYER_LINE, inputTokens: 120 });
  });

  it("a call after the player's line records its turnId, its span and the span's timing", async () => {
    traceLog.attach(() => "trace-chat-b");
    const turnId = traceLog.playerSent("trace-chat-b", 9, { mes: "Open it." }, 4_000);
    const { runtime, records } = setup();
    await runtime.ask("trace-test", request);
    const span = traceLog.dump("trace-chat-b").spans.find((entry) => entry.spanId === records[0].spanId);
    expect(records[0]).toMatchObject({ turnId, use: "trace-test", latencyMs: 40 });
    expect(span).toMatchObject({ turnId, kind: "judge", name: "trace-test", ms: 40, queueMs: 0, tokens: { input: 120, output: 3 }, outcome: "ok" });
  });
});
