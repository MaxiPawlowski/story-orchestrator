import { OWN_NAME_MOVED, ownNamePass, type OwnNameDeps, type OwnNameReply } from "./ownNamePass";
import { REPLY_REPAIR_ORDER } from "./replyRepairs";

const harness = (reply: OwnNameReply | null, overrides: Partial<OwnNameDeps> = {}) => {
  const writes: Array<{ messageId: number; mes: string; reasoning: string }> = [];
  const journal: Array<[string, string]> = [];
  const pass = ownNamePass({
    enabled: () => true, storyChat: () => true, read: () => reply,
    write: (messageId, text) => { writes.push({ messageId, ...text }); return { ok: true }; },
    journal: (summary, note) => { journal.push([summary, note]); },
    ...overrides,
  });
  return { pass, writes, journal };
};

const REPLY: OwnNameReply = { mes: "Mara *checks the rope twice.* \"We leave at dawn.\"", reasoning: "Plan: answer as Mara.", isUser: false, name: "Mara" };

describe("own-name reply repair", () => {
  it("runs after the cross-voice trim", () => {
    expect(REPLY_REPAIR_ORDER.indexOf("own-name")).toBe(REPLY_REPAIR_ORDER.indexOf("cross-voice") + 1);
  });

  it("moves the name inside the action and keeps the thinking", () => {
    const { pass, writes, journal } = harness(REPLY);
    pass(4);
    expect(writes).toEqual([{ messageId: 4, mes: "*Mara checks the rope twice.* \"We leave at dawn.\"", reasoning: "Plan: answer as Mara." }]);
    expect(journal).toEqual([[OWN_NAME_MOVED, "message 4"]]);
  });

  it("reads the swipe the event names, so each swipe is repaired on its own", () => {
    const swipes = [REPLY, { ...REPLY, mes: "*Mara looks up.*" }];
    let current = 0;
    const { pass, writes } = harness(null, { read: () => swipes[current] });
    pass(4);
    current = 1;
    pass(4);
    expect(writes.map((write) => write.mes)).toEqual(["*Mara checks the rope twice.* \"We leave at dawn.\""]);
  });

  it("does nothing when off, outside the story chat, for the player, another name or an empty reply", () => {
    for (const overrides of [{ enabled: () => false }, { storyChat: () => false }]) {
      const { pass, writes } = harness(REPLY, overrides);
      pass(1);
      expect(writes).toEqual([]);
    }
    for (const reply of [
      { ...REPLY, isUser: true },
      { ...REPLY, name: "Bram" },
      { ...REPLY, name: undefined },
      { ...REPLY, mes: "<think></think>" },
      null,
    ]) {
      const { pass, writes, journal } = harness(reply);
      pass(1);
      expect(writes).toEqual([]);
      expect(journal).toEqual([]);
    }
  });

  it("journals nothing when the write is refused", () => {
    const { pass, journal } = harness(REPLY, { write: () => ({ ok: false, reason: "gone" }) });
    pass(2);
    expect(journal).toEqual([]);
  });
});
