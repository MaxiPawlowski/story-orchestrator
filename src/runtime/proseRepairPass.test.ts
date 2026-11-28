import { proseRepairPass, type ProseRepairDeps, type ProseRepairKind, type ProseRepairReply } from "./proseRepairPass";
import { REPLY_REPAIR_ORDER } from "./replyRepairs";
import { defaultGlobalSettings, sanitizeGlobalSettings } from "./settingsModel";

const GAZE = "*Mara ties the rope off at the post, her gaze fixed on the water.* \"We leave at dawn—if the tide holds.\"";
const DASH = "*The dock is quiet—too quiet. A gull cries—once—and the rope creaks.* \"Ready?\"";

const harness = (kind: ProseRepairKind, reply: ProseRepairReply | null, overrides: Partial<ProseRepairDeps> = {}) => {
  const writes: Array<{ messageId: number; mes: string; reasoning: string }> = [];
  const repaired: string[] = [];
  const pass = proseRepairPass(kind, {
    enabled: () => true, storyChat: () => true, read: () => reply,
    write: (messageId, text) => { writes.push({ messageId, ...text }); return { ok: true }; },
    repaired: (what, messageId, result) => { repaired.push(`${what}:${messageId}:${result.repaired}`); },
    ...overrides,
  });
  return { pass, writes, repaired };
};

describe("prose repair passes (59 D2)", () => {
  it("run after keep-last, gaze before dash", () => {
    const keep = REPLY_REPAIR_ORDER.indexOf("keep-last");
    expect(REPLY_REPAIR_ORDER.indexOf("gaze")).toBe(keep + 1);
    expect(REPLY_REPAIR_ORDER.indexOf("dash")).toBe(keep + 2);
  });

  it("are on by default, each behind its own switch", () => {
    expect(defaultGlobalSettings().talk).toMatchObject({ gazeRepair: true, dashRepair: true });
    expect(sanitizeGlobalSettings({ talk: { gazeRepair: false } }).talk).toMatchObject({ gazeRepair: false, dashRepair: true });
    expect(sanitizeGlobalSettings({ talk: { dashRepair: false } }).talk).toMatchObject({ gazeRepair: true, dashRepair: false });
  });

  it("cut a tagged look and keep the thinking and the spoken line", () => {
    const { pass, writes, repaired } = harness("gaze", { mes: GAZE, reasoning: "Plan.", isUser: false, name: "Mara" });
    pass(4);
    expect(writes).toEqual([{ messageId: 4, mes: "*Mara ties the rope off at the post.* \"We leave at dawn—if the tide holds.\"", reasoning: "Plan." }]);
    expect(repaired).toEqual(["gaze:4:1"]);
  });

  it("bring dashes down to the budget and keep the question", () => {
    const { pass, writes } = harness("dash", { mes: DASH, reasoning: "", isUser: false, name: "Mara" });
    pass(2);
    expect(writes[0].mes).toBe("*The dock is quiet—too quiet. A gull cries, once, and the rope creaks.* \"Ready?\"");
  });

  it("write nothing when off, outside the story chat, for the player's line, an empty reply or nothing to repair", () => {
    const reply = { mes: GAZE, reasoning: "", isUser: false, name: "Mara" };
    for (const overrides of [{ enabled: () => false }, { storyChat: () => false }]) {
      const { pass, writes } = harness("gaze", reply, overrides);
      pass(1);
      expect(writes).toEqual([]);
    }
    for (const row of [{ ...reply, isUser: true }, { ...reply, mes: "" }, { ...reply, mes: "*Mara nods.*" }, null]) {
      const { pass, writes } = harness("gaze", row);
      pass(1);
      expect(writes).toEqual([]);
    }
  });

  it("run again on a swipe's new text and leave an already repaired reply alone", () => {
    const row = { mes: GAZE, reasoning: "", isUser: false, name: "Mara" };
    const { pass, writes } = harness("gaze", row, { write: (messageId, text) => { row.mes = text.mes; writes.push({ messageId, ...text }); return { ok: true }; } });
    pass(5);
    pass(5);
    expect(writes).toHaveLength(1);
    row.mes = "*Mara steps back from the edge, her eyes locked on the boat.*";
    pass(5);
    expect(writes).toHaveLength(2);
    expect(row.mes).toBe("*Mara steps back from the edge.*");
  });

  it("report nothing when the write is refused", () => {
    const { pass, repaired } = harness("dash", { mes: DASH, reasoning: "", isUser: false, name: "Mara" }, { write: () => ({ ok: false, reason: "gone" }) });
    pass(1);
    expect(repaired).toEqual([]);
  });
});
