import { parseStoryOrThrow } from "@engine/index";
import { CROSS_VOICE_ACTED_TRIMMED, CROSS_VOICE_KEPT, CROSS_VOICE_LEAD_TRIMMED, CROSS_VOICE_RETOLD_TRIMMED, CROSS_VOICE_SAID_TRIMMED, CROSS_VOICE_TRIMMED, CROSS_VOICE_WORLD_TRIMMED, crossVoicePass, voiceParties, type CrossVoiceDeps, type CrossVoiceReply } from "./crossVoicePass";
import { REPLY_REPAIR_ORDER } from "./replyRepairs";

const story = parseStoryOrThrow({
  id: "dock", title: "Dock", description: "",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }],
  transitions: [],
  roster: [{ id: "mara", name: "Mara" }, { id: "bram", name: "Bram Holt", aliases: ["the Smith"] }],
});

const BODY = "*Mara checks the rope twice and ties it off at the post, then looks back at the dark water.* \"We leave at dawn.\"";

const harness = (reply: CrossVoiceReply | null, overrides: Partial<CrossVoiceDeps> = {}) => {
  const writes: Array<{ messageId: number; mes: string; reasoning: string }> = [];
  const journal: Array<[string, string]> = [];
  const ids: number[] = [];
  const pass = crossVoicePass({
    enabled: () => true, storyChat: () => true, story: () => story, player: () => "Max", read: () => reply,
    write: (messageId, text) => { writes.push({ messageId, ...text }); return { ok: true }; },
    journal: (summary, note, messageId) => { journal.push([summary, note]); ids.push(messageId); },
    ...overrides,
  });
  return { pass, writes, journal, ids };
};

describe("cross-voice trim pass", () => {
  it("runs right after the thought-leak repair", () => {
    expect(REPLY_REPAIR_ORDER.indexOf("cross-voice")).toBe(REPLY_REPAIR_ORDER.indexOf("thought-leak") + 1);
  });

  it("cuts another member's header line and never touches the thinking", () => {
    const { pass, writes, journal } = harness({ mes: `${BODY}\n**Bram:** "Agreed."`, reasoning: "Plan: answer as Mara.", isUser: false, name: "Mara" });
    pass(7);
    expect(writes).toEqual([{ messageId: 7, mes: BODY, reasoning: "Plan: answer as Mara." }]);
    expect(journal[0][0]).toBe(CROSS_VOICE_TRIMMED);
  });

  it("cuts a line written as the player", () => {
    const { pass, writes, journal } = harness({ mes: `${BODY}\nMax: "Then go."`, reasoning: "", isUser: false, name: "Mara" });
    pass(3);
    expect(writes[0].mes).toBe(BODY);
    expect(journal[0][1]).toContain("as you");
  });

  it("keeps a reply the cut would empty, and journals it", () => {
    const { pass, writes, journal } = harness({ mes: "Bram: \"The whole reply is his.\"", reasoning: "", isUser: false, name: "Mara" });
    pass(3);
    expect(writes).toEqual([]);
    expect(journal).toEqual([[CROSS_VOICE_KEPT, expect.stringContaining("message 3")]]);
  });

  it("removes only the member's block from a narrator reply that opens under that member's header (playtest C6/C20)", () => {
    const narration = "*The road runs on north, the trees closing in on both sides as the light goes.*";
    const mes = `Bram: *Bram shifts the hammer on his shoulder and squints down the road.* "Quiet out here. Too quiet."\n${narration}`;
    const { pass, writes, journal } = harness({ mes, reasoning: "Plan.", isUser: false, name: "Dock Narrator" });
    pass(26);
    expect(writes).toEqual([{ messageId: 26, mes: narration, reasoning: "Plan." }]);
    expect(journal).toEqual([[CROSS_VOICE_LEAD_TRIMMED, expect.stringContaining("message 26")]]);
  });

  it("does nothing when off, outside the story chat, for player messages or prose attribution", () => {
    const reply = { mes: `${BODY}\nBram: "Agreed."`, reasoning: "", isUser: false, name: "Mara" };
    for (const overrides of [{ enabled: () => false }, { storyChat: () => false }]) {
      const { pass, writes } = harness(reply, overrides);
      pass(1);
      expect(writes).toEqual([]);
    }
    const user = harness({ ...reply, isUser: true });
    user.pass(1);
    expect(user.writes).toEqual([]);
    const prose = harness({ ...reply, mes: `${BODY} "Fine," Bram said.` });
    prose.pass(1);
    expect(prose.writes).toEqual([]);
  });

  it("resolves the speaker's own names and aliases from the roster", () => {
    const { self, others } = voiceParties(story, "Bram Holt", "Max");
    expect(self).toEqual(expect.arrayContaining(["Bram Holt", "Bram", "the Smith"]));
    expect(others.map((party) => party.id)).toEqual(["mara", "player"]);
  });
});

describe("cross-voice said lines (playtest C6)", () => {
  const narration = "*The wall gives way and grey dust rolls over the square while the bells keep ringing.*";
  const said = "\"We're out of time!\" *Bram's voice calls from the rooftop.* \"Get out!\"";

  it("removes a self-voiced member's quoted lines from a narrator reply", () => {
    const { pass, writes, journal } = harness({ mes: `${narration}\n${said}`, reasoning: "Plan.", isUser: false, name: "Dock Narrator" }, { selfVoiced: () => ["bram"] });
    pass(117);
    expect(writes).toEqual([{ messageId: 117, mes: narration, reasoning: "Plan." }]);
    expect(journal).toEqual([[CROSS_VOICE_SAID_TRIMMED, expect.stringContaining("message 117")]]);
  });

  it("keeps the lines of a member who is not in the group's speaking cast, and the player's echoed words", () => {
    const muted = harness({ mes: `${narration}\n${said}`, reasoning: "", isUser: false, name: "Dock Narrator" }, { selfVoiced: () => [] });
    muted.pass(1);
    expect(muted.writes).toEqual([]);
    const echo = harness({ mes: `${narration}\n"Now!" Max shouts.`, reasoning: "", isUser: false, name: "Dock Narrator" }, { selfVoiced: () => ["bram", "mara"] });
    echo.pass(1);
    expect(echo.writes).toEqual([]);
  });

  it("applies a header cut and a said cut in one write and journals both", () => {
    const mes = `${narration}\n${said}\n**Mara:** "Agreed."`;
    const { pass, writes, journal } = harness({ mes, reasoning: "", isUser: false, name: "Dock Narrator" }, { selfVoiced: () => ["bram", "mara"] });
    pass(5);
    expect(writes).toEqual([{ messageId: 5, mes: narration, reasoning: "" }]);
    expect(journal.map(([summary]) => summary)).toEqual([CROSS_VOICE_TRIMMED, CROSS_VOICE_SAID_TRIMMED]);
  });
});

describe("cross-voice said lines, measured shapes (plan 71 C6 v2)", () => {
  const narrated = parseStoryOrThrow({
    id: "dock2", title: "Dock", description: "",
    qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
    checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }],
    transitions: [],
    roster: [{ id: "narrator", name: "Dock Narrator", view: "omniscient" }, { id: "mara", name: "Mara" }, { id: "bram", name: "Bram Holt" }],
  });
  const narration = "*The wall gives way and grey dust rolls over the square while the bells keep ringing.*";
  const after = "*The bells fall silent over the harbour as the last boat pulls away from the pier.*";

  it("removes a member's quoted line with its lead-in, keeps blank lines between paragraphs and journals the reply's own message id", () => {
    const mes = `${narration}\n\nBram leans on the rail and clears his throat.\n\n"We hold the gate," he says.\n\n${after}`;
    const { pass, writes, journal, ids } = harness({ mes, reasoning: "", isUser: false, name: "Dock Narrator" }, { story: () => narrated, selfVoiced: () => ["bram"] });
    pass(42);
    expect(writes).toEqual([{ messageId: 42, mes: `${narration}\n\n${after}`, reasoning: "" }]);
    expect(journal.map(([summary]) => summary)).toEqual([CROSS_VOICE_SAID_TRIMMED]);
    expect(ids).toEqual([42]);
  });

  it("removes a self-voiced member's narrated act from a narrator reply, keeps a member only placed in the scene (plan 74 C-narrator)", () => {
    const mes = `${narration}\nBram leans on the rail and looks down at the water.\n${after}`;
    const { pass, writes, journal } = harness({ mes, reasoning: "Plan.", isUser: false, name: "Dock Narrator" }, { story: () => narrated, selfVoiced: () => ["bram"] });
    pass(3);
    expect(writes).toEqual([{ messageId: 3, mes: `${narration}\n${after}`, reasoning: "Plan." }]);
    expect(journal.map(([summary]) => summary)).toEqual([CROSS_VOICE_ACTED_TRIMMED]);
    const placed = harness({ mes: `${narration}\nBram stands at the rail.\n${after}`, reasoning: "", isUser: false, name: "Dock Narrator" }, { story: () => narrated, selfVoiced: () => ["bram"] });
    placed.pass(4);
    expect(placed.writes).toEqual([]);
  });

  it("never removes a narrated act from a member's own reply, or for a member not in the group's speaking cast", () => {
    const mes = `${narration}\nBram leans on the rail and looks down at the water.\n${after}`;
    const member = harness({ mes, reasoning: "", isUser: false, name: "Mara" }, { story: () => narrated, selfVoiced: () => ["bram"] });
    member.pass(5);
    expect(member.writes).toEqual([]);
    const muted = harness({ mes, reasoning: "", isUser: false, name: "Dock Narrator" }, { story: () => narrated, selfVoiced: () => [] });
    muted.pass(6);
    expect(muted.writes).toEqual([]);
  });

  it("applies a said cut and an acted cut in one write and journals both", () => {
    const mes = `${narration}\n*Bram's head turns toward the bells.*\nMara sets down her lantern.\n"We go now," she says.\n${after}`;
    const { pass, writes, journal } = harness({ mes, reasoning: "", isUser: false, name: "Dock Narrator" }, { story: () => narrated, selfVoiced: () => ["bram", "mara"] });
    pass(7);
    expect(writes).toEqual([{ messageId: 7, mes: `${narration}\n${after}`, reasoning: "" }]);
    expect(journal.map(([summary]) => summary)).toEqual([CROSS_VOICE_SAID_TRIMMED, CROSS_VOICE_ACTED_TRIMMED]);
  });

  it("removes a member's world outcome only while the narrator is in the group's speaking cast (plan 74 K)", () => {
    const own = "*Mara draws the bowstring back to her cheek and lets the arrow fly across the square.*";
    const mes = `${own}
*The arrow strikes the raider's shoulder and the raider collapses against the well.*`;
    const voiced = harness({ mes, reasoning: "", isUser: false, name: "Mara" }, { story: () => narrated, selfVoiced: () => ["narrator", "mara", "bram"] });
    voiced.pass(8);
    expect(voiced.writes).toEqual([{ messageId: 8, mes: own, reasoning: "" }]);
    expect(voiced.journal.map(([summary]) => summary)).toEqual([CROSS_VOICE_WORLD_TRIMMED]);
    const alone = harness({ mes, reasoning: "", isUser: false, name: "Mara" }, { story: () => narrated, selfVoiced: () => ["mara", "bram"] });
    alone.pass(8);
    expect(alone.writes).toEqual([]);
  });

  it("removes a narrator sentence retelling a member's outcome from this round, never one from before the player's line (plan 74 K)", () => {
    const told = "*Bram swings. The hammer smashes the raider's shield and splinters spray across the cobbles of the square.*";
    const retold = "*Splinters spray across the cobbles as the hammer smashes the raider's shield to pieces.*";
    const rows: Record<number, CrossVoiceReply> = {
      5: { mes: told, reasoning: "", isUser: false, name: "Dock Narrator" },
      6: { mes: "I duck.", reasoning: "", isUser: true, name: "Max" },
      7: { mes: told, reasoning: "", isUser: false, name: "Bram Holt" },
      8: { mes: `${retold}
${narration}`, reasoning: "", isUser: false, name: "Dock Narrator" },
    };
    const { pass, writes, journal } = harness(null, { story: () => narrated, selfVoiced: () => ["narrator", "bram"], read: (id) => rows[id] ?? null });
    pass(8);
    expect(writes).toEqual([{ messageId: 8, mes: narration, reasoning: "" }]);
    expect(journal.map(([summary]) => summary)).toEqual([CROSS_VOICE_RETOLD_TRIMMED]);
    const earlier: Record<number, CrossVoiceReply> = { ...rows, 7: { mes: "I hold.", reasoning: "", isUser: true, name: "Max" } };
    const before = harness(null, { story: () => narrated, selfVoiced: () => ["narrator", "bram"], read: (id) => earlier[id] ?? null });
    before.pass(8);
    expect(before.writes).toEqual([]);
  });

  it("uses the pronoun and lead shapes only in a narrator's reply", () => {
    const mes = `${narration}\nBram leans on the rail.\n"We hold the gate," he says.\n${after}`;
    const member = harness({ mes, reasoning: "", isUser: false, name: "Mara" }, { story: () => narrated, selfVoiced: () => ["bram"] });
    member.pass(4);
    expect(member.writes).toEqual([]);
  });
});
