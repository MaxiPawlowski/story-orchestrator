import * as fs from "node:fs";
import * as path from "node:path";
import { parseStoryOrThrow, type EngineState } from "@engine/index";
import { replyVia, type ModelTransport } from "@extraction/reply";
import { runSharedRead } from "@extraction/sharedRead";
import type { ModelAsk, ModelCall, SharedReadWindow } from "@extraction/index";
import { createModelCallVia } from "./modelCallCore";
import type { ModelCallRecord } from "./modelCallLog";
import { buildModelCalls } from "./modelCalls";
import { runDirectorDecision } from "./talkDirector";

jest.mock("@services/STAPI", () => ({
  settingsAreLoaded: () => true, settingsReady: async () => {}, observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null, getContext: () => ({ chat: [] }),
}));

const METER = { effort: "default" as const, applied: false, collapsed: false, unsupported: null, budget: 0, chars: 0, tokens: null };
const transport = (text: string): ModelTransport => async () => ({ ok: true, text, finish: "stop", meter: METER });

const routedModel = (text: string) => {
  const records: ModelCallRecord[] = [];
  const model = createModelCallVia(replyVia(transport(text)), { settings: () => ({ profileId: "deepseek" }) as never, exists: () => true, planted: false, record: (record) => records.push(record) });
  return { model, records };
};

const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "test/fixtures/extractor.story.json"), "utf8")) as Record<string, unknown>;
const story = parseStoryOrThrow(raw);
const state = { activeCheckpointId: "start", boundary: 3, lastMessageId: 2, blackboard: { values: {}, versions: {}, latched: {} }, visitedAnchors: [] } as unknown as EngineState;
const window = { from: 0, to: 1, messages: [{ index: 0, messageId: 0, speaker: "Mara", text: "The key is under the mat." }, { index: 1, messageId: 1, speaker: "Max", text: "I look." }] } as SharedReadWindow;

describe("v2.5 07 A5: audits carry the span of the call that answered them", () => {
  it("the routed call tells its caller the span it recorded", async () => {
    const { model, records } = routedModel("NO_DELTA");
    const seen: Array<{ spanId: string; route: string }> = [];
    await model("prompt", { role: "read", pass: "read", onCall: (call) => seen.push(call) });
    expect(seen).toEqual([{ spanId: records[0].spanId, route: "deepseek" }]);
  });

  it("a shared read stamps the answering span, and the calls table names its route instead of 'route not recorded'", async () => {
    const { model, records } = routedModel("NO_DELTA");
    const ask: ModelAsk = { role: "read", pass: "read" };
    const { audit } = await runSharedRead({ story, state, priority: 1, reason: "cadence", window, model, ask });
    expect(audit.spanId).toBe(records.at(-1)?.spanId);
    const rows = buildModelCalls({ judgeCalls: [], audits: [audit], talkDecisions: [], curatorPass: null, routed: records });
    expect(rows.find((row) => row.role === "read:cadence")?.route).toBe("deepseek");
  });

  it("a read whose model reports no span keeps route null, and an unknown span is never guessed", () => {
    const audit = { id: "a", createdAt: "2026-12-12T00:00:00.000Z", priority: 1, reason: "cadence", contractHash: "h", scope: [], window: { from: 0, to: 1 }, prompt: "", rawResponse: "", acceptedDeltas: [], rejected: [] };
    const rows = buildModelCalls({ judgeCalls: [], audits: [audit as never, { ...audit, id: "b", spanId: "missing" } as never], talkDecisions: [], curatorPass: null, routed: [] });
    expect(rows.map((row) => row.route)).toEqual([null, null]);
  });

  it("a director pick and a curator pass link the same way", async () => {
    const { model, records } = routedModel("SPEAKER: Arin");
    const callDirector = async (prompt: string, signal: AbortSignal) => {
      const call = { spanId: null as string | null };
      const reply = await (model as ModelCall)(prompt, { role: "director", pass: "director", signal, onCall: ({ spanId }) => { call.spanId = spanId; } });
      return { text: reply.text, spanId: call.spanId };
    };
    const decision = await runDirectorDecision({ getCheckpointInfo: () => ({ name: "Gate", objective: "Open it.", storyTitle: "S" }), callDirector }, {
      control: { allow_silence: false } as never, candidates: [{ rosterId: "arin", name: "Arin" }] as never, window: [], handBack: false, sceneWork: false, leadPreferred: false,
    });
    expect(decision).toMatchObject({ kind: "member", rosterId: "arin", spanId: records[0].spanId });
    const talk = { at: "2026-12-12T00:00:01.000Z", messageId: 3, checkpointId: "cp", chosenRosterId: "arin", chosenName: "Arin", source: "director" as const, latencyMs: 10, spanId: records[0].spanId };
    const curator = { at: "2026-12-12T00:00:02.000Z", reason: "boundary", prompt: "", rawResponse: "", proposed: 0, dropped: [], spanId: records[0].spanId };
    const rows = buildModelCalls({ judgeCalls: [], audits: [], talkDecisions: [talk], curatorPass: curator, routed: records });
    expect(rows.find((row) => row.role === "director")?.route).toBe("deepseek");
    expect(rows.find((row) => row.role === "curator:boundary")?.route).toBe("deepseek");
  });
});
