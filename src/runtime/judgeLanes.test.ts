import { askJudge, buildPairRequest, defaultJudgeSettings, type JudgeCallRecord, type JudgeGate, type JudgeLane, type JudgeResponse, type JudgeTransport } from "@judge/index";
import { JudgeRuntime } from "./judge";
import { testOwnership } from "../../test/findings/testOwnership";

const answer = (queueMs?: number): JudgeResponse => ({ model: "jev-1.13.0", answers: { same_thing: { type: "noul", noul: 0.9 } }, ...(queueMs === undefined ? {} : { queueMs }) });

const runtimeWith = (lanes?: () => boolean) => {
  const seen: Array<JudgeLane | undefined> = [];
  const records: JudgeCallRecord[] = [];
  const transport: JudgeTransport = async (_request, options) => { seen.push(options.lane); return answer(40); };
  const settings = { ...defaultJudgeSettings(), enabled: true };
  const runtime = new JudgeRuntime({
    getSettings: () => settings, transport, status: async () => ({ configured: true }), record: (record) => records.push(record),
    context: () => ({ boundary: 1, messageId: 2 }), ownership: testOwnership(), now: () => 1000, ...(lanes ? { lanes } : {}),
  });
  return { runtime, seen, records };
};

describe("judge calls carry their lane (v3.0 73 W-A)", () => {
  it("tags path uses path and everything else background, and a caller can move a call off the path", async () => {
    const env = runtimeWith();
    await env.runtime.ask("director", buildPairRequest("a", "b1"));
    await env.runtime.ask("lore", buildPairRequest("a", "b2"));
    await env.runtime.ask("memoryPairs", buildPairRequest("a", "b3"));
    await env.runtime.ask("lore", buildPairRequest("a", "b4"), { lane: "background" });
    expect(env.seen).toEqual(["path", "path", "background", "background"]);
    expect(env.records.map((record) => record.lane)).toEqual(["path", "path", "background", "background"]);
  });

  it("records the queue wait the plugin reported", async () => {
    const env = runtimeWith();
    await env.runtime.ask("director", buildPairRequest("a", "b"));
    expect(env.records[0]).toMatchObject({ use: "director", lane: "path", queueMs: 40 });
  });

  it("control: with the switch off every call rides one lane, as before", async () => {
    const env = runtimeWith(() => false);
    await env.runtime.ask("memoryPairs", buildPairRequest("a", "b1"));
    await env.runtime.ask("memoryPairs", buildPairRequest("a", "b2"));
    expect(env.seen).toEqual(["path", "path"]);
  });

  it("the queue wait adds the page gate's wait to the plugin's", async () => {
    let clock = 0;
    const gate: JudgeGate = {
      acquire: async (_signal, lane) => { clock += lane === "path" ? 10 : 250; return () => undefined; },
      setCapacity: () => undefined, capacity: () => 2, inFlight: () => 0, queued: () => 0,
      backoff: async () => undefined, coolFor: () => undefined, coolingFor: () => 0,
    };
    const transport: JudgeTransport = async () => answer(40);
    const background = await askJudge(transport, buildPairRequest("a", "b"), { timeoutMs: 1000, gate, lane: "background", now: () => clock });
    expect(background.queueMs).toBe(290);
    const cached = new Map<string, JudgeResponse>();
    const path = await askJudge(transport, buildPairRequest("a", "c"), { timeoutMs: 1000, gate, lane: "path", now: () => clock, cache: cached });
    expect(path.queueMs).toBe(50);
    const hit = await askJudge(transport, buildPairRequest("a", "c"), { timeoutMs: 1000, gate, lane: "path", now: () => clock, cache: cached });
    expect(hit).toMatchObject({ cached: true });
    expect(hit.queueMs).toBeUndefined();
  });
});
