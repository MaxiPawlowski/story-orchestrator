import { REPLY_REPAIR_ORDER } from "./replyRepairs";
import { defaultGlobalSettings, sanitizeGlobalSettings } from "./settingsModel";
import { GLUED_CAPITAL_REMOVED, STRAY_SCRIPT_REMOVED, strayScriptPass, type StrayScriptDeps, type StrayScriptReply } from "./strayScriptPass";

const harness = (reply: StrayScriptReply | null, overrides: Partial<StrayScriptDeps> = {}) => {
  const writes: Array<{ messageId: number; mes: string; reasoning: string }> = [];
  const journal: Array<[string, string, number]> = [];
  const pass = strayScriptPass({
    enabled: () => true, storyChat: () => true, read: () => reply,
    write: (messageId, text) => { writes.push({ messageId, ...text }); return { ok: true }; },
    journal: (summary, note, messageId) => { journal.push([summary, note, messageId]); },
    ...overrides,
  });
  return { pass, writes, journal };
};

const MES = "*Mara kneels by the cold hearth and studies the ash.* She hums the old tune with a wild,祈祷 (prayer-like) intensity.";
const FIXED = "*Mara kneels by the cold hearth and studies the ash.* She hums the old tune with a wild, prayer-like intensity.";
const REPLY: StrayScriptReply = { mes: MES, reasoning: "Plan: 祈祷 stays in the thinking.", isUser: false, name: "Mara" };

describe("stray script reply repair (plan 71 C47)", () => {
  it("runs last in the repair chain", () => {
    expect(REPLY_REPAIR_ORDER.at(-1)).toBe("stray-script");
  });

  it("is on by default behind display.strayScriptRepair", () => {
    expect(defaultGlobalSettings().display.strayScriptRepair).toBe(true);
    expect(sanitizeGlobalSettings({ display: { strayScriptRepair: false } }).display.strayScriptRepair).toBe(false);
    expect(sanitizeGlobalSettings({}).display.strayScriptRepair).toBe(true);
  });

  it("repairs the visible reply, keeps the thinking and journals the repair", () => {
    const { pass, writes, journal } = harness(REPLY);
    pass(7);
    expect(writes).toEqual([{ messageId: 7, mes: FIXED, reasoning: REPLY.reasoning }]);
    expect(journal).toEqual([[STRAY_SCRIPT_REMOVED, "message 7: 1 run(s), 1 gloss(es) kept", 7]]);
  });

  it("does nothing when off, outside the story chat, for the player, an empty or a clean reply", () => {
    for (const overrides of [{ enabled: () => false }, { storyChat: () => false }]) {
      const { pass, writes } = harness(REPLY, overrides);
      pass(1);
      expect(writes).toEqual([]);
    }
    for (const reply of [{ ...REPLY, isUser: true }, { ...REPLY, mes: "<think>祈祷</think>" }, { ...REPLY, mes: FIXED }, null]) {
      const { pass, writes, journal } = harness(reply);
      pass(1);
      expect(writes).toEqual([]);
      expect(journal).toEqual([]);
    }
  });

  it("takes a stray capital stuck to a word out in the same write and journals it apart (plan 75 C)", () => {
    const { pass, writes, journal } = harness({ ...REPLY, mes: `${MES} "I hold the ridgeT. Go."` });
    pass(9);
    expect(writes).toEqual([{ messageId: 9, mes: `${FIXED} "I hold the ridge. Go."`, reasoning: REPLY.reasoning }]);
    expect(journal).toEqual([
      [STRAY_SCRIPT_REMOVED, "message 9: 1 run(s), 1 gloss(es) kept", 9],
      [GLUED_CAPITAL_REMOVED, "message 9: 1 letter(s)", 9],
    ]);
    const only = harness({ ...REPLY, mes: "*Ren waits by the gate.* \"The roadT is clear.\"" });
    only.pass(3);
    expect(only.writes.map((write) => write.mes)).toEqual(["*Ren waits by the gate.* \"The road is clear.\""]);
    expect(only.journal).toEqual([[GLUED_CAPITAL_REMOVED, "message 3: 1 letter(s)", 3]]);
  });

  it("journals nothing when the write is refused", () => {
    const { pass, journal } = harness(REPLY, { write: () => ({ ok: false, reason: "gone" }) });
    pass(2);
    expect(journal).toEqual([]);
  });
});
