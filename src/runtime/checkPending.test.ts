import { StoryEngine, parseStoryOrThrow, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { createChanceSeams } from "./chance";
import { CHECK_PENDING_HEADER, awaitingAttempt, checkPendingBlock } from "./checkPending";
import { CHECK_OUTCOME_HEADER, checkOutcomeBlock, checkRecordsAt, createChecks, recordChecks, type ChecksRuntimeState } from "./storyCheckDraws";

const IDS = { chatId: "chat-a", storyId: "wall" };

const raw = (check: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  id: "wall", title: "Wall", description: "Synthetic.", roster: [],
  qualities: [
    { key: "tried_climb", type: "bool", source: "extractor", rubric: "Has the party started climbing the wall?" },
    { key: "tried_gate", type: "bool", source: "extractor", rubric: "Did they try to force the gate?" },
    { key: "climbed", type: "bool", source: "code", rubric: "Did the climb succeed?" },
    { key: "gate_open", type: "bool", source: "code", rubric: "Did the gate give?" },
  ],
  checkpoints: [
    {
      id: "base", name: "Base", type: "anchor", start: true, objective: "Climb.",
      checks: [{ id: "climb", label: "Climb the wall", quality: "climbed", roll: { sides: 20, target: 12 }, narrate: "public", when: { q: "tried_climb", op: "==", v: true }, ...check }],
    },
    { id: "top", name: "Top", type: "anchor", objective: "Rest." },
    { id: "yard", name: "Yard", type: "anchor", objective: "Look around." },
  ],
  transitions: [
    { from: "base", to: "top", priority: 0, gate: { all: [{ q: "tried_climb", op: "==", v: true }, { q: "climbed", op: "==", v: true }] } },
    {
      from: "base", to: "yard", priority: 1, gate: { all: [{ q: "tried_gate", op: "==", v: true }, { q: "gate_open", op: "==", v: true }] },
      check: { id: "gate", label: "Force the gate", quality: "gate_open", roll: { sides: 20, target: 30 }, narrate: "public" },
    },
  ],
  ...extra,
});

const playing = (story: NormalizedStory) => {
  const seams = createChanceSeams(() => ({ ...IDS, boundary: 0, qualities: story.qualities, story }), () => undefined);
  const engine = new StoryEngine({ now: () => 0, derive: seams.derive });
  engine.loadStory(story);
  let message = 0;
  let checks: ChecksRuntimeState = createChecks();
  const turn = (deltas: Record<string, PrimitiveValue> = {}) => {
    message += 2;
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: Object.entries(deltas).map(([q, v]) => ({ q, v, source: "extractor" as const })) });
    engine.commitBoundary({ lastMessageId: message, chatLength: message + 1 });
    checks = recordChecks(checks, checkRecordsAt(story, IDS, engine.stateLog.at(-1)!));
    return message;
  };
  const swipe = (at: number) => {
    expect(engine.rollbackTo(engine.boundaryBeforeMessage(at) ?? 0)).toEqual({ ok: true, result: "applied" });
    message = at - 2;
  };
  return { engine, turn, swipe, checks: () => checks, state: () => engine.serialize() };
};

describe("v3.0 47 B2: a check's outcome is not narrated before it is rolled", () => {
  it("defect: today the reply to the attempt gets no outcome and no instruction to wait, so it can narrate a result", () => {
    const story = parseStoryOrThrow(raw());
    const run = playing(story);
    const attemptReply = run.turn();
    expect(checkOutcomeBlock(story, run.checks().records, attemptReply)).toBeNull();
    expect(checkPendingBlock(story, run.state(), true)).toContain("- Climb the wall");
  });

  it("lists every public check that waits for its attempt, until it rolls", () => {
    const story = parseStoryOrThrow(raw());
    const run = playing(story);
    run.turn();
    expect(awaitingAttempt(story, run.state()).map(({ check }) => check.id)).toEqual(["climb", "gate"]);
    expect(checkPendingBlock(story, run.state(), true)).toBe([CHECK_PENDING_HEADER, "- Climb the wall", "- Force the gate"].join("\n"));
    const rolledAt = run.turn({ tried_climb: true });
    const decided = checkOutcomeBlock(story, run.checks().records, rolledAt);
    expect(decided?.startsWith(CHECK_OUTCOME_HEADER)).toBe(true);
    const after = run.state().activeCheckpointId === "base" ? ["- Force the gate"] : [];
    const pending = checkPendingBlock(story, run.state(), true);
    expect(pending ? pending.split("\n").slice(1) : []).toEqual(after);
  });

  it("a transition check stops waiting once the rest of its gate holds", () => {
    const story = parseStoryOrThrow(raw({ when: undefined, narrate: "hidden" }));
    const run = playing(story);
    run.turn({ tried_gate: true });
    expect(run.state().activeCheckpointId).toBe("base");
    expect(checkPendingBlock(story, run.state(), true)).toBeNull();
  });

  it("hidden checks, a checkpoint check without when, and the switch off add nothing", () => {
    const hidden = parseStoryOrThrow(raw({ narrate: "hidden" }, { transitions: [] }));
    expect(checkPendingBlock(hidden, playing(hidden).state(), true)).toBeNull();
    const immediate = parseStoryOrThrow(raw({ when: undefined }, { transitions: [] }));
    const run = playing(immediate);
    run.turn();
    expect(checkPendingBlock(immediate, run.state(), true)).toBeNull();
    const story = parseStoryOrThrow(raw());
    expect(checkPendingBlock(story, playing(story).state(), false)).toBeNull();
    expect(checkPendingBlock(null, null, true)).toBeNull();
  });

  it("rollback = replay: a swipe of the reply that rolled makes the check wait again, and the replay rolls it the same", () => {
    const story = parseStoryOrThrow(raw({}, { transitions: [] }));
    const run = playing(story);
    run.turn();
    const rolledAt = run.turn({ tried_climb: true });
    const first = checkOutcomeBlock(story, run.checks().records, rolledAt);
    expect(checkPendingBlock(story, run.state(), true)).toBeNull();
    run.swipe(rolledAt);
    expect(checkPendingBlock(story, run.state(), true)).toContain("- Climb the wall");
    const again = run.turn({ tried_climb: true });
    expect(again).toBe(rolledAt);
    expect(checkOutcomeBlock(story, run.checks().records, again)).toBe(first);
    expect(checkPendingBlock(story, run.state(), true)).toBeNull();
  });
});
