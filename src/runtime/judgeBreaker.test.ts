import { createJudgeBreaker, defaultJudgeSettings, JUDGE_BREAKER_COOL_MS, JUDGE_BREAKER_ERRORS, JUDGE_FINAL_COOL_MS, JudgePluginError, openBreakerOf,
  type JudgeCallRecord, type JudgeRequest, type JudgeResponse, type JudgeTransport } from "@judge/index";
import { JudgeRuntime } from "./judge";
import { testOwnership } from "../../test/findings/testOwnership";

const request: JudgeRequest = { state: { scene: "the hall" }, questions: { here: { type: "noul", instructions: "Is `scene` a hall?" } } };
const answer: JudgeResponse = { model: "jev-1.13.0", answers: { here: { type: "noul", noul: 0.9 } } };

const setup = (transport: JudgeTransport) => {
  const records: JudgeCallRecord[] = [];
  const clock = { now: 1_000_000 };
  const base = defaultJudgeSettings();
  const calls = jest.fn(transport);
  const runtime = new JudgeRuntime({ ownership: testOwnership(), getSettings: () => ({ ...base, enabled: true, uses: { ...base.uses, director: true } }),
    transport: calls, status: async () => ({ configured: true }), record: (record) => records.push(record), context: () => ({ boundary: 1, messageId: 2 }), now: () => clock.now });
  return { runtime, records, clock, calls };
};

const refusing = (status: number): JudgeTransport => async () => { throw new JudgePluginError(status); };

describe("plan 86 E1: judge HTTP status and breaker", () => {
  it("keeps the upstream status on the call record", async () => {
    const { runtime, records } = setup(refusing(500));
    const result = await runtime.ask("director", request);
    expect(result).toMatchObject({ fallback: "error", status: 500 });
    expect(records[0]).toMatchObject({ fallback: "error", status: 500 });
  });

  it("treats 402 as final: one call, then every use falls back at once until the cool-down ends", async () => {
    const { runtime, records, clock, calls } = setup(refusing(402));
    expect(await runtime.ask("director", request)).toMatchObject({ fallback: "quota", status: 402 });
    expect(records[0].breaker).toMatchObject({ reason: "quota", status: 402 });
    for (let i = 0; i < 5; i += 1) expect(await runtime.ask("director", request)).toMatchObject({ fallback: "unavailable", answers: null });
    expect(calls).toHaveBeenCalledTimes(1);
    expect(records.slice(1).every((record) => record.fallback === "unavailable" && record.breaker?.reason === "quota")).toBe(true);
    expect(openBreakerOf(records, clock.now)).toMatchObject({ reason: "quota" });
    clock.now += JUDGE_FINAL_COOL_MS;
    expect(runtime.breakerState()).toBeNull();
    await runtime.ask("director", request);
    expect(calls).toHaveBeenCalledTimes(2);
  });

  it("treats 401 as final too", async () => {
    const { runtime, calls } = setup(refusing(401));
    await runtime.ask("director", request);
    await runtime.ask("director", request);
    expect(calls).toHaveBeenCalledTimes(1);
    expect(runtime.breakerState()).toMatchObject({ reason: "auth", status: 401 });
  });

  it("opens after N errors in a row, one retry after the cool-down reopens it, an answer closes it", async () => {
    let failing = true;
    const { runtime, calls, clock, records } = setup(async () => { if (failing) throw new JudgePluginError(502); return answer; });
    for (let i = 0; i < JUDGE_BREAKER_ERRORS; i += 1) await runtime.ask("director", request);
    expect(runtime.breakerState()).toMatchObject({ reason: "errors", status: 502 });
    await runtime.ask("director", request);
    expect(calls).toHaveBeenCalledTimes(JUDGE_BREAKER_ERRORS);
    clock.now += JUDGE_BREAKER_COOL_MS;
    await runtime.ask("director", request);
    expect(calls).toHaveBeenCalledTimes(JUDGE_BREAKER_ERRORS + 1);
    expect(runtime.breakerState()).toMatchObject({ reason: "errors" });
    clock.now += JUDGE_BREAKER_COOL_MS;
    failing = false;
    expect((await runtime.ask("director", request)).answers).not.toBeNull();
    expect(runtime.breakerState()).toBeNull();
    expect(openBreakerOf(records, clock.now)).toBeUndefined();
  });

  it("an answer between errors resets the count; timeouts and busy answers do not count", () => {
    const breaker = createJudgeBreaker({ errors: 3 });
    breaker.observe({ answered: false, fallback: "error" }, 0);
    breaker.observe({ answered: false, fallback: "error" }, 0);
    breaker.observe({ answered: true }, 0);
    breaker.observe({ answered: false, fallback: "error" }, 0);
    breaker.observe({ answered: false, fallback: "timeout" }, 0);
    breaker.observe({ answered: false, fallback: "busy" }, 0);
    breaker.observe({ answered: false, fallback: "cancelled" }, 0);
    expect(breaker.current(0)).toBeNull();
    breaker.observe({ answered: false, fallback: "error" }, 0);
    expect(breaker.observe({ answered: false, fallback: "error" }, 0)).toMatchObject({ reason: "errors" });
  });
});
