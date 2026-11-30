import type { InnerBeat } from "@memory/index";
import { loadInnerRender } from "@memory/index";
import { createInnerBeatHost, type InnerBeatHostDeps } from "../innerBeatHost";
import { installSpikeSeams, type CarryInput } from "../spikeSeams";
import { aimsIn, CARRY_LABEL, CARRY_MAX_CHARS, CARRY_WINDOW, pickCarry, ThoughtCarry } from "./thoughtCarry";

beforeAll(async () => { await loadInnerRender(); });

type ChatRow = { name: string; mes: string; is_user?: boolean; is_system?: boolean; extra?: { reasoning?: string } };

const KAEL = [
  "Kael's character: proud, guarded.",
  "Kael's goals: get the map back before the guild council meets.",
  "Response: Kael will answer curtly.",
  "Plan:",
  "- Kael will glare at Max.",
  "- I need to write two paragraphs and keep the tone tense.",
].join("\n");

const LYRA = "Lyra wants to leave the city before dawn. I should describe the rain.";

const chat = (): ChatRow[] => [
  { name: "Kael", mes: "Give it back.", extra: { reasoning: KAEL } },
  { name: "Max", mes: "No.", is_user: true },
  { name: "Lyra", mes: "Enough, both of you.", extra: { reasoning: LYRA } },
];

const input = (rows: ChatRow[], name = "Kael", from = 0, players: string[] = ["Max"]): CarryInput => ({ rosterId: name.toLowerCase(), name, rows, players, from });

describe("v2.8 A13 L5 thought carry: the pure picker", () => {
  it("takes the member's own standing aim from a goals line before any action step", () => {
    expect(aimsIn(KAEL, "Kael", ["Max"])[0]).toBe("get the map back before the guild council meets.");
    expect(pickCarry(input(chat()))).toEqual({ line: `${CARRY_LABEL} get the map back before the guild council meets.`, messageId: 0 });
  });

  it("takes a stated want when no goals line exists, and never another member's reasoning", () => {
    expect(pickCarry(input(chat(), "Lyra")).line).toBe("");
    const rows = [...chat(), { name: "Max", mes: "Fine.", is_user: true }];
    expect(pickCarry(input(rows, "Lyra"))).toEqual({ line: `${CARRY_LABEL} Lyra wants to leave the city before dawn.`, messageId: 2 });
    expect(pickCarry(input(rows, "Kael")).line).not.toContain("Lyra");
  });

  it("refuses every writing instruction and meta line (negative controls)", () => {
    const meta = [
      "Kael's goals: write a vivid reply.", "Kael wants to narrate the vault.", "Kael needs to describe the room.", "Goals: keep the tone dark.",
      "She wants to end the reply on a hook.", "He plans to respond in two paragraphs.", "I want to portray her as cold.", "Kael wants to stay in character.",
      "Kael intends to follow the user's lead.", "Kael's priority: advance the plot.", "Goal: depict the rain.", "She hopes to move the scene along.",
      "They want the dialogue to feel tense.", "Kael wants to show his personality traits.", "Aims: stop where Max can act.", "Kael plans to use third person prose.",
      "He wants to add sensory detail.", "Motivation: the reader should feel dread.", "Kael aims to match the persona card.", "Kael wants to obey the system prompt.",
      "I should write Kael's response.", "Kael wants to give NPCs a voice.",
    ];
    for (const line of meta) expect([line, aimsIn(line, "Kael", ["Max"])]).toEqual([line, []]);
  });

  it("refuses a line whose subject is the player, or another named character", () => {
    expect(aimsIn("Max wants to open the door.", "Kael", ["Max"])).toEqual([]);
    expect(aimsIn("Lyra wants to open the door.", "Kael", ["Max"])).toEqual([]);
    expect(aimsIn("Goals: Max hands over the map.", "Kael", ["Max"])).toEqual([]);
    expect(aimsIn("Kael wants Max to hand over the map.", "Kael", ["Max"])).toEqual(["Kael wants Max to hand over the map."]);
  });

  it("picker fix: refuses first-person author voice (synthetic counterexamples)", () => {
    const voice = [
      "I need to keep Kael guarded.", "I should have Kael refuse the deal.", "I'll make Kael glare at the door.", "My goals: keep the pace quick.",
      "Goals: let me keep Kael cold.", "Kael wants to stall; I think that fits.", "Goals: we keep Kael angry.", "Kael needs to win, so I must show it.",
    ];
    for (const line of voice) expect([line, aimsIn(line, "Kael", ["Max"])]).toEqual([line, []]);
  });

  it("picker fix: refuses a line whose subject is the player under any name variant, or the persona", () => {
    const players = ["Max Nightriver", "The Wanderer"];
    const cases = [
      "Goals: Max and Kael sneak out and infiltrate the keep.", "Goals: Nightriver hands over the map.", "Goals: Max's crew gets inside.",
      "Goals: the wanderer opens the gate.", "Goals: Wanderer pays the toll.", "Kael wants the player to open the gate.",
    ];
    for (const line of cases) expect([line, aimsIn(line, "Kael", players)]).toEqual([line, []]);
    expect(aimsIn("Kael wants Max to hand over the map.", "Kael", players)).toEqual(["Kael wants Max to hand over the map."]);
    expect(aimsIn("Goals: get the map back from Max.", "Kael", players)).toEqual(["get the map back from Max."]);
  });

  it("picker fix: refuses narrative-direction markers", () => {
    const meta = [
      "Kael needs to react to the encounter.", "Kael needs to reconcile this.", "Goals: remember the earlier oath.", "Kael needs to show how the others feel.",
      "Goal: impersonate the guard during this parley.", "Kael needs to determine if the guard is present.", "Kael needs to match this reality.",
      "Kael wants to maintain the mood.", "Kael needs to stay true to his past.", "Goals:",
    ];
    for (const line of meta) expect([line, aimsIn(line, "Kael", ["Max"])]).toEqual([line, []]);
    expect(aimsIn("Kael wants to leave the city before the bell.", "Kael", ["Max"])).toEqual(["Kael wants to leave the city before the bell."]);
  });

  it("skips the member's in-progress draft row, reads only the window and the current checkpoint", () => {
    const drafting = [...chat(), { name: "Max", mes: "Well?", is_user: true }, { name: "Kael", mes: "", extra: { reasoning: "Kael's goals: something newer" } }];
    expect(pickCarry(input(drafting)).messageId).toBe(0);
    expect(pickCarry(input(chat(), "Kael", 1))).toEqual({ line: "", reason: "no-reply" });
    const long: ChatRow[] = [chat()[0], ...Array.from({ length: CARRY_WINDOW + 1 }, (_, index) => ({ name: "Max", mes: `line ${index}`, is_user: true }))];
    expect(pickCarry(input(long))).toEqual({ line: "", reason: "no-reply" });
  });

  it("names why nothing was carried", () => {
    expect(pickCarry(input([{ name: "Kael", mes: "Hm." }, { name: "Max", mes: "?", is_user: true }]))).toEqual({ line: "", reason: "no-reasoning", messageId: 0 });
    expect(pickCarry(input([{ name: "Kael", mes: "Hm.", extra: { reasoning: "I need to write a reply." } }, { name: "Max", mes: "?", is_user: true }])))
      .toEqual({ line: "", reason: "no-aim", messageId: 0 });
  });

  it("v3.0 74 C-inner: refuses a long aim instead of cutting it mid-thought", () => {
    expect(aimsIn(`Goals: ${"reach the tower and ".repeat(20)}rest.`, "Kael", [])).toEqual([]);
    const fits = `Goals: ${"reach the tower and ".repeat(5)}rest.`;
    expect(aimsIn(fits, "Kael", [])[0].length).toBeLessThanOrEqual(CARRY_MAX_CHARS);
  });

  it("v3.0 74 C-inner: refuses a generic aim that names no concrete move", () => {
    for (const line of ["Kael wants to survive.", "Goals: stay alive.", "Kael needs to do what is right.", "Kael's goals: win.", "Kael wants to keep everyone safe."]) {
      expect([line, aimsIn(line, "Kael", ["Max"])]).toEqual([line, []]);
    }
    expect(aimsIn("Kael wants to buy a horse.", "Kael", ["Max"])).toEqual(["Kael wants to buy a horse."]);
  });

  it("rollback ≡ replay: the line is a function of the rows alone, so a cut chat and a chat that never grew agree, and a swipe changes it", () => {
    const grown = [...chat(), { name: "Max", mes: "Fine.", is_user: true }, { name: "Kael", mes: "Then go.", extra: { reasoning: "Kael wants to lock the gate behind them." } }, { name: "Max", mes: "Bye.", is_user: true }];
    for (let cut = 1; cut <= grown.length; cut += 1) {
      const replayed = JSON.parse(JSON.stringify(grown.slice(0, cut))) as ChatRow[];
      expect(pickCarry(input(grown.slice(0, cut)))).toEqual(pickCarry(input(replayed)));
    }
    const swiped = grown.map((row, index) => (index === 4 ? { ...row, extra: { reasoning: "Kael's goals: buy a horse." } } : row));
    expect(pickCarry(input(grown)).line).toContain("lock the gate");
    expect(pickCarry(input(swiped)).line).toContain("buy a horse");
  });

  it("switched off answers off and counts; it keeps no state but counters", () => {
    let on = false;
    const carry = new ThoughtCarry(() => on);
    expect(carry.carry(input(chat()))).toEqual({ line: "", reason: "off" });
    on = true;
    expect(carry.carry(input(chat())).line).toContain("get the map back");
    expect(carry.carry(input(chat(), "Nobody")).reason).toBe("no-reply");
    expect(carry.stats).toEqual({ asked: 3, carried: 1, off: 1, noReply: 1, noReasoning: 0, noAim: 0 });
    expect(Object.keys(carry)).toEqual(["enabled", "stats"]);
  });
});

describe("v2.8 A13 L5 thought carry: the beat host", () => {
  const rows: ChatRow[] = [...chat(), { name: "Max", mes: "Well?", is_user: true }];
  const host = (over: Partial<InnerBeatHostDeps> = {}, beats: InnerBeat[] = []) => {
    const journal = jest.fn();
    const model = jest.fn();
    const deps = {
      getStory: () => ({ roster: [{ id: "kael", name: "Kael" }], requirements: { personas: ["Max"] } }),
      getState: () => ({ activeCheckpointId: "cp1", checkpointStartedMessageId: -1 }),
      chatId: () => "chat-a",
      chatRows: () => rows,
      getBeats: () => beats,
      setBeats: () => {},
      journal,
      model,
      enabled: () => true,
      harvest: () => true,
      personas: () => ["Max"],
      memberName: (id: string) => (id === "kael" ? "Kael" : id),
      group: () => true,
      enabledIds: () => ["kael"],
      fanOut: () => "lead",
      ownership: { mint: () => ({}), check: () => false },
      ...over,
    } as unknown as InnerBeatHostDeps;
    const built = createInnerBeatHost(deps);
    return { beatFor: built.beatFor, prepare: built.prepare, journal, model };
  };
  let release = () => {};
  beforeEach(() => { const carry = new ThoughtCarry(() => true); release = installSpikeSeams({ carry: (value) => carry.carry(value) }); });
  afterEach(() => release());

  it("carries the member's own aim when no fresh beat exists, asks no model, and journals it once after the draft settles", async () => {
    const { beatFor, prepare, journal, model } = host();
    expect(beatFor("kael")).toBe(`${CARRY_LABEL} get the map back before the guild council meets.`);
    expect(model).not.toHaveBeenCalled();
    expect(journal).not.toHaveBeenCalled();
    await prepare("kael");
    expect(journal).toHaveBeenCalledWith("No inner beat for Kael");
    expect(journal).toHaveBeenLastCalledWith("Inner thought carried for Kael", "from message 0");
    expect(journal).toHaveBeenCalledTimes(2);
  });

  it("a fresh beat wins over the carry", () => {
    const beat: InnerBeat = { chatId: "chat-a", memberId: "kael", basedOnMessageId: 3, checkpointId: "cp1", beat: "Stall them.", at: "t" };
    expect(host({}, [beat]).beatFor("kael")).toBe("Stall them.");
    expect(host({}, [{ ...beat, basedOnMessageId: 2 }]).beatFor("kael")).toBe(`${CARRY_LABEL} get the map back before the guild council meets.`);
  });

  it("never carries with the reasoning harvest off, the inner beat off, or the spike seam absent", () => {
    expect(host({ harvest: () => false }).beatFor("kael")).toBe("");
    expect(host({ enabled: () => false }).beatFor("kael")).toBe("");
    release();
    expect(host().beatFor("kael")).toBe("");
  });

  it("reads only rows after the checkpoint started", async () => {
    const { beatFor, prepare, journal } = host({ getState: () => ({ activeCheckpointId: "cp1", checkpointStartedMessageId: 0 }) } as never);
    expect(beatFor("kael")).toBe("");
    await prepare("kael");
    expect(journal).toHaveBeenLastCalledWith("No thought to carry for Kael", "no-reply");
  });
});
