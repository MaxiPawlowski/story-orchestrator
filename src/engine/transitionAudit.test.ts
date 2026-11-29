import { parseStoryOrThrow, StoryEngine, type DerivedQualityView, type PrimitiveValue } from "@engine/index";

const raw = (patch: { minTurns?: number; urgent?: boolean; agency?: boolean } = {}) => ({
  id: "audit", title: "Audit", description: "transition audit fixture",
  qualities: [
    { key: "oath", type: "enum", values: ["none", "sworn"], source: "extractor", latching: true, rubric: "Oath?", commit_evidence: { sworn: "\\bswear\\b" } },
    { key: "banner", type: "string", source: "extractor", rubric: "Banner name" },
    { key: "found", type: "bool", source: "extractor", latching: true, rubric: "Found?" },
    { key: "storm", type: "bool", source: "code", roll: { sides: 6, target: 6 }, rubric: "Storm roll" },
  ],
  checkpoints: [
    { id: "hall", name: "Hall", objective: "x", type: "anchor", start: true, ...(patch.minTurns ? { min_turns: patch.minTurns } : {}),
      ...(patch.agency ? { agency: { objective_kind: "player_action" } } : {}) },
    { id: "road", name: "Road", objective: "x", type: "anchor" },
    { id: "wall", name: "Wall", objective: "x", type: "anchor" },
  ],
  transitions: [
    { from: "hall", to: "road", priority: 2, gate: { all: [{ q: "oath", op: "==", v: "sworn" }, { q: "banner", op: "!=", v: "" }] }, ...(patch.urgent ? { urgent: true } : {}) },
    { from: "road", to: "wall", priority: 1, gate: { all: [{ q: "storm", op: "==", v: true }, { q: "found", op: "==", v: true }] } },
  ],
  roster: [],
});

const engineFor = (story = parseStoryOrThrow(raw()), storm: () => boolean = () => false) => {
  const engine = new StoryEngine({ now: () => 0, derive: (_view: DerivedQualityView) => [{ q: "storm", v: storm() as PrimitiveValue }] });
  engine.loadStory(story);
  return engine;
};

const idle = (engine: StoryEngine, message: number) => engine.commitBoundary({ lastMessageId: message, chatLength: message + 1 });

const read = (engine: StoryEngine, origin: string, from: number, to: number, deltas: Array<{ q: string; v: PrimitiveValue; evidenceAt?: number; evidenceFromPlayer?: boolean }>) =>
  engine.enqueue({ source: "extractor", origin, blackboardVersionSum: 0, turnRange: { from, to }, deltas: deltas.map((delta) => ({ ...delta, source: "extractor" as const })) });

describe("v3.0 73 W-D: the fired transition's audit", () => {
  it("records each true leaf's value, boundary, read, input range and evidence message", () => {
    const engine = engineFor();
    idle(engine, 1);
    idle(engine, 3);
    read(engine, "r1", 2, 5, [{ q: "oath", v: "sworn", evidenceAt: 4, evidenceFromPlayer: true }, { q: "banner", v: "Red Hand", evidenceAt: 5 }]);
    idle(engine, 5);
    const audit = engine.stateLog[engine.stateLog.length - 1].audit;
    expect(audit).toMatchObject({ boundary: 3, from: "hall", to: "road", inCheckpoint: 3, pace: null, playerAct: true });
    expect(audit?.leaves).toEqual([
      { q: "oath", op: "==", v: "sworn", value: "sworn", source: "read", boundary: 3, since: 3, origin: "r1", reads: ["r1"], range: { from: 2, to: 5 }, evidenceAt: 4, player: true },
      { q: "banner", op: "!=", v: "", value: "Red Hand", source: "read", boundary: 3, since: 3, origin: "r1", reads: ["r1"], range: { from: 2, to: 5 }, evidenceAt: 5 },
    ]);
    expect(audit?.early).toEqual(["single-read"]);
  });

  it("a gate met by two reads across boundaries is not a single read; a boundary without a fire has no audit", () => {
    const engine = engineFor();
    idle(engine, 1);
    idle(engine, 3);
    read(engine, "r1", 2, 4, [{ q: "oath", v: "sworn", evidenceAt: 4, evidenceFromPlayer: true }]);
    idle(engine, 4);
    read(engine, "r2", 5, 6, [{ q: "banner", v: "Red Hand", evidenceAt: 6 }]);
    idle(engine, 6);
    expect(engine.stateLog[2].audit).toBeUndefined();
    expect(engine.stateLog[3].audit?.leaves.map((leaf) => [leaf.q, leaf.since, leaf.origin])).toEqual([["oath", 3, "r1"], ["banner", 4, "r2"]]);
    expect(engine.stateLog[3].audit?.early).toEqual([]);
  });

  it("flags an early fire unless min_turns or urgent paces the edge", () => {
    const fire = (patch: Parameters<typeof raw>[0]) => {
      const engine = engineFor(parseStoryOrThrow(raw(patch)));
      read(engine, "r1", 0, 1, [{ q: "oath", v: "sworn", evidenceAt: 1, evidenceFromPlayer: true }]);
      read(engine, "r2", 0, 1, [{ q: "banner", v: "Red Hand", evidenceAt: 1 }]);
      idle(engine, 1);
      return engine.stateLog[0].audit;
    };
    expect(fire({})?.early).toEqual(["early-in-checkpoint"]);
    expect(fire({ urgent: true })).toMatchObject({ pace: "urgent", early: [] });
  });

  it("names a player-act gate with no player evidence", () => {
    const engine = engineFor(parseStoryOrThrow(raw({ agency: true })));
    idle(engine, 1);
    idle(engine, 3);
    read(engine, "r1", 2, 4, [{ q: "oath", v: "sworn", evidenceAt: 4 }]);
    idle(engine, 4);
    read(engine, "r2", 5, 6, [{ q: "banner", v: "Red Hand", evidenceAt: 6 }]);
    idle(engine, 6);
    expect(engine.stateLog[3].audit?.early).toEqual(["no-player-evidence"]);
  });

  it("a seeded roll beside one fresh read is roll-decided; beside a read that held a turn it is not", () => {
    const run = (heldFirst: boolean) => {
      let storm = false;
      const engine = engineFor(parseStoryOrThrow(raw()), () => storm);
      engine.activateCheckpoint("road", { lastMessageId: 1, chatLength: 2 });
      idle(engine, 2);
      idle(engine, 3);
      read(engine, "r1", 3, 4, [{ q: "found", v: true, evidenceAt: 4 }]);
      if (heldFirst) idle(engine, 4);
      storm = true;
      idle(engine, 5);
      return engine.stateLog[engine.stateLog.length - 1].audit;
    };
    const fresh = run(false);
    expect(fresh?.leaves.map((leaf) => [leaf.q, leaf.source])).toEqual([["storm", "roll"], ["found", "read"]]);
    expect(fresh?.early).toEqual(["roll-decided"]);
    expect(run(true)?.early).toEqual([]);
  });

  it("an author /cp set is the evidence it names", () => {
    const engine = engineFor();
    idle(engine, 1);
    idle(engine, 3);
    engine.enqueue({ source: "mechanical", blackboardVersionSum: 0, deltas: [{ q: "oath", v: "sworn", source: "extractor", writer: "manual" }] });
    read(engine, "r1", 2, 4, [{ q: "banner", v: "Red Hand", evidenceAt: 4 }]);
    idle(engine, 4);
    const audit = engine.stateLog[engine.stateLog.length - 1].audit;
    expect(audit?.leaves.map((leaf) => leaf.source)).toEqual(["author", "read"]);
    expect(audit?.early).toEqual([]);
  });

  it("rollback drops the audit with its boundary, and the replay records the same audit", () => {
    const play = (engine: StoryEngine) => {
      read(engine, "r1", 2, 5, [{ q: "oath", v: "sworn", evidenceAt: 4, evidenceFromPlayer: true }, { q: "banner", v: "Red Hand", evidenceAt: 5 }]);
      idle(engine, 5);
    };
    const engine = engineFor();
    idle(engine, 1);
    idle(engine, 3);
    play(engine);
    const recorded = engine.stateLog[2].audit;
    expect(engine.rollbackTo(2)).toEqual({ ok: true, result: "applied" });
    expect(engine.stateLog.some((entry) => entry.audit)).toBe(false);
    play(engine);
    expect(engine.stateLog[2].audit).toEqual(recorded);
    const reloaded = engineFor();
    reloaded.hydrate(engine.serialize(), JSON.parse(JSON.stringify(engine.serializeHistory())));
    expect(reloaded.stateLog[2].audit).toEqual(recorded);
  });
});
