import { StoryEngine } from "../engine";
import { parseStory, parseStoryOrThrow } from "../validate";
import {
  agendaEndKey, agendaLeftKey, agendaMethodKey, agendaRepeatsKey, agendaStepKey, commitKey, methodStepKey, type NormalizedStory, type PrimitiveValue,
} from "../schema";
import { deriveLife } from "./derive";
import { landedSteps, lifeAuthorRows, privateLifeLines } from "./lines";
import { commitmentLatches, heardCommitmentRows, commitmentHooks } from "./commitments";
import { agendaPlan } from "./agendaPlan";
import { gatedWorldInfo } from "../worldInfoEffects";
import { uncoveredCodeKeys } from "../rollbackDetectors";

const is = (key: string, v: PrimitiveValue = true) => ({ q: key, op: "==", v });
const bool = (key: string) => ({ key, type: "bool", source: "extractor", rubric: `Whether ${key}.` });
const KEYS = ["ring_stolen", "at_docks", "debt_paid", "gave_up", "storm", "met_bryn", "helped"];

const debt = (patch: Record<string, unknown> = {}) => ({
  id: "debt", goal: "Repay the smuggler before the festival", pace: "per_n_boundaries", every: 1, priority: 4,
  methods: [
    { id: "sell", limit: "never sells a friend's things", steps: [{ text: "sold her mother's ring" }, { text: "sold her boat" }], abandon_when: is("ring_stolen") },
    { id: "borrow", when: { not: is("at_docks") }, steps: [{ text: "asked the moneylender for a loan" }, { text: "signed the loan", asks: "bryn" }] },
    { id: "smuggle", steps: [{ text: "ran one cargo for the smuggler", repeat: true }] },
  ],
  ends: [{ id: "paid", label: "Paid in full", when: is("debt_paid") }, { id: "quit", when: is("gave_up") }],
  ...patch,
});

const raw = (agenda: Record<string, unknown> = debt(), extra: Record<string, unknown> = {}) => ({
  title: "Agenda lab", description: "Synthetic plans with ways and ends.",
  roster: [
    { id: "arin", name: "Arin", agenda: [agenda, { id: "home", goal: "Find a quiet home", pace: "per_n_boundaries", every: 5, steps: [{ text: "asked about rooms" }] }],
      commitments: [
        { id: "map", to: "bryn", what: "bring back the harbour map", made_when: is("met_bryn"), kept_when: is("helped") },
        { id: "gate", what: "get past the north gate together", made_when: "start", kept_when: is("storm") },
      ] },
    { id: "bryn", name: "Bryn", agenda: [{ id: "shop", goal: "Keep the shop open", pace: "per_n_boundaries", every: 1, priority: 2, steps: [{ text: "opened late" }, { text: "hired a boy for the counter" }] }] },
    { id: "cael", name: "Cael" },
  ],
  qualities: KEYS.map(bool),
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "Begin." }],
  transitions: [],
  ...extra,
});

const STORY = parseStoryOrThrow(raw());

const play = (story: NormalizedStory = STORY, on: () => boolean = () => true) => {
  const engine = new StoryEngine({ now: () => 0, derive: (view) => deriveLife(story, view, []) });
  engine.useAgendaSwitch(on);
  engine.loadStory(story);
  let at = 0;
  const turn = (deltas: Record<string, PrimitiveValue> = {}) => {
    at += 2;
    const entries = Object.entries(deltas).map(([q, v]) => ({ q, v, source: "extractor" as const }));
    if (entries.length) engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: entries });
    engine.commitBoundary({ lastMessageId: at, chatLength: at + 1 });
    return engine.serialize().blackboard.values;
  };
  return { engine, turn, values: () => engine.serialize().blackboard.values };
};

const method = (values: Record<string, PrimitiveValue>) => values[agendaMethodKey("arin", "debt")];

describe("v3.0 50: an agenda pursues its goal by authored ways", () => {
  it("takes the first way that fits, switches when its abandon_when fires, at that boundary, and never goes back (D floor)", () => {
    const run = play();
    expect(method(run.turn())).toBe("sell");
    expect(run.values()[methodStepKey("arin", "debt", "sell")]).toBe(1);
    const switched = run.turn({ ring_stolen: true });
    expect(method(switched)).toBe("borrow");
    expect(switched[agendaLeftKey("arin", "debt", "sell")]).toBe(run.engine.serialize().boundary);
    expect(switched[methodStepKey("arin", "debt", "borrow")]).toBe(1);
    const after = [run.turn({ ring_stolen: false }), run.turn(), run.turn()];
    after.forEach((values) => expect(method(values)).not.toBe("sell"));
    expect(run.values()[methodStepKey("arin", "debt", "sell")]).toBe(1);
  });

  it("lists a repeat step once however often it repeats (plan 85 B1)", () => {
    const smuggle = { id: "smuggle", goal: "Clear the debt", pace: "per_n_boundaries", every: 1, steps: [{ text: "asked around" }, { text: "ran one cargo", repeat: true }] };
    const story = parseStoryOrThrow(raw(smuggle));
    const values = { [agendaStepKey("arin", "smuggle")]: 2, [agendaRepeatsKey("arin", "smuggle")]: 3 };
    expect(agendaPlan("arin", story.roster[0].agenda![0], values).done.map((step) => step.text)).toEqual(["asked around", "ran one cargo"]);
    expect(privateLifeLines(story, values, "arin").split("\n").filter((line) => line.includes("ran one cargo"))).toHaveLength(1);
  });

  it("sets aside a way whose when lapses, and takes it again when it holds", () => {
    const run = play();
    run.turn();
    run.turn({ ring_stolen: true });
    expect(method(run.values())).toBe("borrow");
    expect(method(run.turn({ at_docks: true }))).toBe("smuggle");
    expect(run.values()[agendaLeftKey("arin", "debt", "borrow")]).toBeUndefined();
    expect(method(run.turn({ at_docks: false }))).toBe("borrow");
  });

  it("latches the first listed end that holds, and the plan stops moving", () => {
    const run = play();
    run.turn();
    const ended = run.turn({ debt_paid: true, gave_up: true });
    expect(ended[agendaEndKey("arin", "debt")]).toBe("paid");
    const steps = ended[methodStepKey("arin", "debt", "sell")];
    run.turn({ debt_paid: false, ring_stolen: true });
    expect(run.values()[agendaEndKey("arin", "debt")]).toBe("paid");
    expect(run.values()[methodStepKey("arin", "debt", "sell")]).toBe(steps);
    expect(method(run.values())).toBe("sell");
  });

  it("switched off: a plan with ways pauses, a way given up stays given up, a latched end stays, a plain plan moves as before", () => {
    let on = true;
    const run = play(STORY, () => on);
    run.turn();
    run.turn({ ring_stolen: true });
    const before = run.values();
    on = false;
    run.turn({ ring_stolen: false, debt_paid: true });
    run.turn();
    expect(method(run.values())).toBe("borrow");
    expect(run.values()[agendaLeftKey("arin", "debt", "sell")]).toBe(before[agendaLeftKey("arin", "debt", "sell")]);
    expect(run.values()[methodStepKey("arin", "debt", "borrow")]).toBe(before[methodStepKey("arin", "debt", "borrow")]);
    expect(run.values()[agendaEndKey("arin", "debt")]).toBeUndefined();
    expect(run.values()[agendaStepKey("bryn", "shop")]).toBe(2);
    on = true;
    expect(run.turn()[agendaEndKey("arin", "debt")]).toBe("paid");
  });

  it("rolls back like a replay (200 seeds)", () => {
    const lcg = (seed: number) => { let state = seed; return () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648; };
    for (let seed = 1; seed <= 200; seed += 1) {
      const random = lcg(seed * 7919);
      const turns = Array.from({ length: 24 }, () => Object.fromEntries(KEYS.filter(() => random() < 0.2).map((key) => [key, random() < 0.6])) as Record<string, PrimitiveValue>);
      const full = play();
      turns.forEach((turn) => full.turn(turn));
      const cut = 1 + Math.floor(random() * (turns.length - 1));
      const reopened = new StoryEngine({ now: () => 0, derive: (view) => deriveLife(STORY, view, []) });
      reopened.loadStory(STORY);
      reopened.hydrate(full.engine.serialize(), full.engine.serializeHistory());
      reopened.rollbackTo(cut);
      const replay = play();
      turns.slice(0, cut).forEach((turn) => replay.turn(turn));
      expect(reopened.serialize().blackboard.values).toEqual(replay.values());
    }
  });

  it("names each landed step by its way, and the census holds every way's world_info", () => {
    const run = play();
    const before = run.values();
    const after = run.turn();
    expect(landedSteps(STORY, before, after).map((landed) => landed.ref)).toContain("arin:debt/sell:0");
    const lore = { world_info: { enable: [{ lorebook: "Lab", comments: ["Loan signed"] }] } };
    const json = raw(debt({ methods: [{ id: "sell", steps: [{ text: "sold the ring", effect: lore }] }] }));
    expect([...(gatedWorldInfo([json]).get("Lab") ?? [])]).toEqual(["Loan signed"]);
  });

  it("covers every compiled key with a rollback detector", () => {
    expect(uncoveredCodeKeys(STORY, new Set(KEYS))).toEqual([]);
  });
});

describe("v3.0 50: only the member is told its aim, way, limit and whom to ask", () => {
  it("the holder's block holds aim, way, limit and asks; another member's never does (D floor)", () => {
    const run = play();
    const values = run.turn();
    const own = privateLifeLines(STORY, values, "arin");
    expect(own).toContain("- Your aim: Repay the smuggler before the festival");
    expect(own).toContain("- Your way toward it for now: sold her boat");
    expect(own).toContain("- A line you will not cross: never sells a friend's things");
    for (const other of ["bryn", "cael"]) {
      const block = privateLifeLines(STORY, values, other);
      ["never sells a friend's things", "Repay the smuggler", "sold her boat", "moneylender"].forEach((text) => expect(block).not.toContain(text));
    }
    run.turn({ ring_stolen: true });
    expect(privateLifeLines(STORY, run.values(), "arin")).toContain("- You could ask Bryn for help with it.");
  });

  it("lists at most the top two open plans by priority, and an existing plan without priority or ways adds no line", () => {
    const values = play().turn();
    const lines = privateLifeLines(STORY, values, "arin").split("\n").filter((line) => line.startsWith("- Your aim"));
    expect(lines).toEqual(["- Your aim: Repay the smuggler before the festival"]);
    expect(privateLifeLines(STORY, values, "bryn")).toContain("- Your aim: Keep the shop open");
  });

  it("switched off: a plan with ways shows only its aim", () => {
    const values = play().turn();
    const off = privateLifeLines(STORY, values, "arin", [], 0, false);
    expect(off).toContain("- Your aim: Repay the smuggler before the festival");
    expect(off).not.toContain("Your way toward it");
    expect(off).not.toContain("A line you will not cross");
    expect(agendaPlan("arin", STORY.life!.members[0].agenda[0], values, false).moving).toBe(false);
  });

  it("the author row shows the way, the ways given up and the end", () => {
    const run = play();
    run.turn();
    run.turn({ ring_stolen: true });
    const row = lifeAuthorRows(STORY, run.values()).find((entry) => entry.id === "arin")!.agendas[0];
    expect(row).toMatchObject({ method: "borrow", left: ["sell"], end: null, next: "signed the loan" });
  });
});

describe("v3.0 50: a promise to another member", () => {
  it("is told to the holder and the promisee only, never to the player's pages or the director", () => {
    const run = play();
    const values = run.turn({ met_bryn: true });
    expect(values[commitKey("arin", "map", "made")]).toBeDefined();
    expect(privateLifeLines(STORY, values, "arin")).toContain("- You told Bryn you would bring back the harbour map.");
    expect(privateLifeLines(STORY, values, "bryn")).toContain("- Arin told you they would bring back the harbour map. It is not done yet.");
    expect(privateLifeLines(STORY, values, "cael")).not.toContain("harbour map");
    expect(heardCommitmentRows(STORY, values, "arin").map((row) => row.text)).toEqual(["Promised you: get past the north gate together (open)"]);
    expect(commitmentHooks(STORY, values).join(" ")).not.toContain("harbour map");
    const kept = run.turn({ helped: true });
    expect(privateLifeLines(STORY, kept, "bryn", [], run.engine.serialize().boundary)).toContain("- Arin kept their word to you: bring back the harbour map.");
  });

  it("switched off: it is never latched and never read as a promise to the player", () => {
    const values = { met_bryn: true } as Record<string, PrimitiveValue>;
    expect(commitmentLatches(STORY, { boundary: 1, values, agendas: false })).toEqual([]);
    expect(commitmentLatches(STORY, { boundary: 1, values }).map((write) => write.q)).toEqual([commitKey("arin", "map", "made")]);
    const made = { ...values, [commitKey("arin", "map", "made")]: 1 };
    expect(privateLifeLines(STORY, made, "arin", [], 2, false)).not.toContain("harbour map");
    expect(privateLifeLines(STORY, made, "bryn", [], 2, false)).not.toContain("harbour map");
  });
});

describe("v3.0 50: validation", () => {
  const errors = (json: unknown) => { const parsed = parseStory(json); return Array.isArray(parsed) ? parsed.map((error) => `${error.path}: ${error.message}`) : []; };

  it("refuses a fourth way, ways with steps, a way named none, a bad asks and an end that holds at the start", () => {
    const four = debt({ methods: ["a", "b", "c", "d"].map((id) => ({ id, steps: [{ text: id }] })) });
    expect(errors(raw(four)).join("\n")).toContain("at most 3 methods");
    expect(errors(raw(debt({ steps: [{ text: "x" }] }))).join("\n")).toContain("drop steps");
    expect(errors(raw(debt({ methods: [{ id: "none", steps: [{ text: "x" }] }] }))).join("\n")).toContain("kept for");
    expect(errors(raw(debt({ methods: [{ id: "a", steps: [{ text: "x", asks: "arin" }] }] }))).join("\n")).toContain("asks names another");
    expect(errors(raw(debt({ ends: [{ id: "early", when: { not: is("storm") } }] }))).join("\n")).toContain("holds before anything happens");
    expect(errors(raw())).toEqual([]);
  });

  it("refuses a promise to the holder itself or to an id outside the roster", () => {
    const bad = raw();
    (bad.roster[0] as { commitments: Array<Record<string, unknown>> }).commitments[0].to = "ghost";
    expect(errors(bad).join("\n")).toContain("a commitment is to the player or to another cast member's id");
  });
});
