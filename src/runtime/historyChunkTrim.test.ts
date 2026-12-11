const handlers = new Map<string, (...args: unknown[]) => void>();
const host = { chat: [] as Array<{ mes: string; is_user: boolean; extra: Record<string | symbol, unknown> }>, chatId: "chat-a", characterId: 3 as number | undefined };

jest.mock("@services/STAPI", () => ({
  getContext: () => host,
  subscribeToHostEvents: (entries: Array<{ eventName: string; handler: (...args: unknown[]) => void }>) => {
    entries.forEach((entry) => handlers.set(entry.eventName, entry.handler));
    return () => handlers.clear();
  },
}));

import { ChunkTrim, keyOf, type TrimRow } from "./historyChunkTrim";
import { startChunkTrim } from "./historyChunkHost";
import { withholds } from "./generationLifecycle";

const IGNORE = Symbol.for("ignore");
const CONTEXT = 1000;
const text = (index: number) => `line ${index} ${"word ".repeat(18)}`.trim();

const liveOf = (count: number) => Array.from({ length: count }, (_, index) => ({ mes: text(index), is_user: index % 2 === 0, extra: {} as Record<string | symbol, unknown> }));
const promptRows = (live: typeof host.chat): TrimRow[] => live.map((message) => ({ ...message }));
const isIgnored = (row: TrimRow) => Boolean((row.extra as Record<symbol, unknown>)[IGNORE]);
const stTrim = (rows: TrimRow[], capacityRows: number): string => rows.filter((row) => !isIgnored(row)).slice(-capacityRows).map((row) => `### ${String(row.mes)}`).join("\n");

const stEmit = (rows: TrimRow[], capacityRows: number) => ({
  mesSendString: "",
  finalMesSend: rows.filter((row) => !isIgnored(row)).slice(-capacityRows).map((row) => ({ message: `### ${String(row.mes)}\n`, extensionPrompts: [] })),
});

const unitOf = (enabled = true, lastInContext: number | null = null) => new ChunkTrim({
  enabled: () => enabled, chatId: () => host.chatId, member: () => host.characterId ?? null, live: () => host.chat, estimate: (value) => Math.ceil(value.length / 4), withholds,
  lastInContext: () => lastInContext,
});

beforeEach(() => {
  host.chat = liveOf(60);
  host.chatId = "chat-a";
  host.characterId = 3;
});

describe("ChunkTrim", () => {
  it("leaves the prompt alone until SillyTavern has been seen trimming, then learns the capacity", () => {
    const unit = unitOf();
    const rows = promptRows(host.chat);
    expect(unit.apply(rows, "normal", CONTEXT, 59)?.floor).toBe(0);
    expect(rows.some(isIgnored)).toBe(false);
    const sample = unit.observe(stTrim(rows, 20), "chat-a");
    expect(sample).toBeGreaterThan(0);
    expect(unit.capacity(keyOf("chat-a", 3, CONTEXT))).toBe(Math.floor(sample! * 0.97));
  });

  it("then keeps the first prompt row fixed across turns and marks only the prompt copy", () => {
    const unit = unitOf();
    unit.apply(promptRows(host.chat), "normal", CONTEXT, 59);
    unit.observe(stTrim(promptRows(host.chat), 20), "chat-a");
    const starts: number[] = [];
    for (let turn = 0; turn < 30; turn += 1) {
      host.chat = [...host.chat, ...liveOf(host.chat.length + 1).slice(host.chat.length)];
      const rows = promptRows(host.chat);
      unit.apply(rows, "normal", CONTEXT, host.chat.length - 1);
      starts.push(rows.findIndex((row) => !isIgnored(row)));
      expect(unit.observe(stTrim(rows, 20), "chat-a")).toBeNull();
    }
    const moves = starts.filter((start, index) => index > 0 && start !== starts[index - 1]).length;
    expect(moves).toBeLessThanOrEqual(8);
    expect(host.chat.some((message) => message.extra[IGNORE])).toBe(false);
  });

  it("keys capacity per member: another member starts unmeasured", () => {
    const unit = unitOf();
    unit.apply(promptRows(host.chat), "normal", CONTEXT, 59);
    unit.observe(stTrim(promptRows(host.chat), 20), "chat-a");
    host.characterId = 4;
    const rows = promptRows(host.chat);
    expect(unit.apply(rows, "normal", CONTEXT, 59)?.floor).toBe(0);
    expect(unit.capacity(keyOf("chat-a", 4, CONTEXT))).toBeNull();
  });

  it("does nothing when off, on quiet or impersonate, or for another chat's observation", () => {
    const off = unitOf(false);
    expect(off.apply(promptRows(host.chat), "normal", CONTEXT, 59)).toBeNull();
    const unit = unitOf();
    expect(unit.apply(promptRows(host.chat), "quiet", CONTEXT, 59)).toBeNull();
    expect(unit.apply(promptRows(host.chat), "impersonate", CONTEXT, 59)).toBeNull();
    unit.apply(promptRows(host.chat), "normal", CONTEXT, 59);
    expect(unit.observe(stTrim(promptRows(host.chat), 20), "chat-b")).toBeNull();
  });

  it("never learns from a continue (its last row is not in the history block)", () => {
    const unit = unitOf();
    unit.apply(promptRows(host.chat), "continue", CONTEXT, 59);
    expect(unit.observe(stTrim(promptRows(host.chat), 20), "chat-a")).toBeNull();
  });

  it("seeds the capacity from where SillyTavern last cut, so the first reply after a reload already trims", () => {
    const unit = unitOf(true, 40);
    const rows = promptRows(host.chat);
    const outcome = unit.apply(rows, "normal", CONTEXT, 59);
    expect(outcome?.capacity).not.toBeNull();
    expect(outcome?.floor).toBeGreaterThan(40);
    expect(unitOf(true, 0).apply(promptRows(host.chat), "normal", CONTEXT, 59)?.floor).toBe(0);
    expect(unitOf(true, 58).apply(promptRows(host.chat), "normal", CONTEXT, 59)?.floor).toBe(0);
  });

  it("refuses a seed or sample larger than the whole reply budget, then learns from the next trim (plan 85 B3)", () => {
    const unit = unitOf(true, 1);
    const rows = promptRows(host.chat);
    const outcome = unit.apply(rows, "normal", CONTEXT, 59);
    expect(outcome).toMatchObject({ floor: 0, capacity: null });
    expect(unit.observe(stTrim(rows, 60), "chat-a")).toBeNull();
    unit.apply(promptRows(host.chat), "normal", CONTEXT, 59);
    const sample = unit.observe(stTrim(promptRows(host.chat), 20), "chat-a");
    expect(sample).toBeGreaterThan(0);
    expect(sample).toBeLessThanOrEqual(CONTEXT);
    expect(unit.apply(promptRows(host.chat), "normal", CONTEXT, 59)?.floor).toBeGreaterThan(30);
  });

  it("the recorded 2026-12-07 shape: a seed from row 9 on a long chat at a 31,368 budget is refused", () => {
    host.chat = Array.from({ length: 480 }, (_, index) => ({ mes: `row ${index} ${"word ".repeat(150)}`.trim(), is_user: index % 3 === 0, extra: {} as Record<string | symbol, unknown> }));
    const unit = unitOf(true, 9);
    const outcome = unit.apply(promptRows(host.chat), "normal", 31368, 479);
    expect(outcome).toMatchObject({ floor: 0, capacity: null });
    expect(outcome!.remainder).toBeGreaterThan(70000);
  });

  it("an empty history block is no evidence", () => {
    const unit = unitOf();
    unit.apply(promptRows(host.chat), "normal", CONTEXT, 59);
    expect(unit.observe("", "chat-a")).toBeNull();
    expect(unit.capacity(keyOf("chat-a", 3, CONTEXT))).toBeNull();
  });

  it("refuses an implausibly small sample", () => {
    const unit = unitOf();
    unit.apply(promptRows(host.chat), "normal", CONTEXT, 59);
    expect(unit.observe(stTrim(promptRows(host.chat), 2), "chat-a")).toBeNull();
  });
});

describe("startChunkTrim (host wiring)", () => {
  it("learns from the history block ST combined, then trims the next prompt in one chunk", () => {
    const live = startChunkTrim(() => true);
    const first = promptRows(host.chat);
    live.apply(first, "normal", CONTEXT, 59);
    handlers.get("GENERATE_BEFORE_COMBINE_PROMPTS")?.(stEmit(first, 20));
    handlers.get("GENERATE_AFTER_DATA")?.({ prompt: "whole prompt" }, false);
    expect(globalThis.storyOrchestratorChunkTrim?.capacity(keyOf("chat-a", 3, CONTEXT))).toBeGreaterThan(0);
    const next = promptRows(host.chat);
    const outcome = live.apply(next, "normal", CONTEXT, 59);
    expect(outcome?.dropped).toBeGreaterThan(40);
    expect(outcome?.fits).toBe(true);
    live.dispose();
    expect(globalThis.storyOrchestratorChunkTrim).toBeUndefined();
  });

  it("reads the kept rows from finalMesSend: ST fills mesSendString only after the event (plan 85 B3)", () => {
    const live = startChunkTrim(() => true);
    const rows = promptRows(host.chat);
    live.apply(rows, "normal", CONTEXT, 59);
    handlers.get("GENERATE_BEFORE_COMBINE_PROMPTS")?.({ mesSendString: "" });
    handlers.get("GENERATE_AFTER_DATA")?.({ prompt: "whole prompt" }, false);
    expect(globalThis.storyOrchestratorChunkTrim?.capacity(keyOf("chat-a", 3, CONTEXT))).toBeNull();
    live.apply(rows, "normal", CONTEXT, 59);
    handlers.get("GENERATE_BEFORE_COMBINE_PROMPTS")?.(stEmit(rows, 20));
    handlers.get("GENERATE_AFTER_DATA")?.({ prompt: "whole prompt" }, false);
    expect(globalThis.storyOrchestratorChunkTrim?.capacity(keyOf("chat-a", 3, CONTEXT))).toBeGreaterThan(0);
    live.dispose();
  });

  it("ignores a dry run and reads Chat Completion history from user and assistant messages", () => {
    const live = startChunkTrim(() => true);
    const rows = promptRows(host.chat);
    live.apply(rows, "normal", CONTEXT, 59);
    handlers.get("GENERATE_AFTER_DATA")?.({ messages: [] }, true);
    live.apply(rows, "normal", CONTEXT, 59);
    const kept = rows.slice(-20).map((row) => ({ role: row.is_user ? "user" : "assistant", content: String(row.mes) }));
    handlers.get("GENERATE_AFTER_DATA")?.({ messages: [{ role: "system", content: text(1) }, ...kept] }, false);
    expect(globalThis.storyOrchestratorChunkTrim?.capacity(keyOf("chat-a", 3, CONTEXT))).toBeGreaterThan(0);
    live.dispose();
  });
});
