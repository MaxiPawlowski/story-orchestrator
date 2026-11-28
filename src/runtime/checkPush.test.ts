import { StoryEngine, checkPushedKey, checksById, parseStory, parseStoryOrThrow, rollbackMoved, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { IN_CHAT_COPY } from "@features/inChatCopy";
import { createChanceSeams } from "./chance";
import { isPushLine, setPushSwitch } from "./checkPush";
import { deriveQualities } from "./stretchTurns";
import { pushChips } from "./inChat";
import { checkOutcomeBlock, checkRecordsAt, checkUnits, createChecks, pushUnits, recordChecks, rollbackChecks, type ChecksRuntimeState } from "./storyCheckDraws";

const PUSH = IN_CHAT_COPY.pushText("Climb");

const raw = (check: Record<string, unknown> = {}) => ({
  id: "climb", title: "Climb", description: "Synthetic.", roster: [],
  qualities: [
    { key: "at_wall", type: "bool", source: "extractor", rubric: "Is the party at the wall?" },
    { key: "tried", type: "bool", source: "extractor", rubric: "Did they try?" },
    { key: "climbed", type: "bool", source: "code", rubric: "Did the climb succeed?" },
    { key: "climb_degree", type: "enum", values: ["miss", "weak", "strong"], source: "code", rubric: "How well." },
  ],
  checkpoints: [{ id: "base", name: "Base", type: "anchor", start: true, objective: "Climb." }, { id: "top", name: "Top", type: "anchor", objective: "Rest." }],
  transitions: [{
    from: "base", to: "top", priority: 0,
    gate: { all: [{ q: "at_wall", op: "==", v: true }, { q: "climbed", op: "==", v: true } ] },
    check: { id: "climb", label: "Climb", quality: "climbed", roll: { sides: 1000, target: 500 }, narrate: "public", ...check },
  }],
});

type Row = { is_user: boolean; mes: string; name: string };

const playing = (story: NormalizedStory, chatId: string) => {
  const ids = { chatId, storyId: "climb" };
  const chat: Row[] = [{ is_user: false, mes: "Greeting.", name: "Narrator" }];
  const seams = createChanceSeams(() => ({ ...ids, boundary: 0, qualities: story.qualities, story }), () => undefined);
  const engine = new StoryEngine({ now: () => 0, derive: deriveQualities(seams, () => story, () => chat) });
  engine.loadStory(story);
  let checks: ChecksRuntimeState = createChecks();
  const turn = (line: string, deltas: Record<string, PrimitiveValue> = {}) => {
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: Object.entries(deltas).map(([q, v]) => ({ q, v, source: "extractor" as const })) });
    chat.push({ is_user: true, mes: line, name: "You" }, { is_user: false, mes: "A reply.", name: "Narrator" });
    engine.commitBoundary({ lastMessageId: chat.length - 1, chatLength: chat.length });
    checks = recordChecks(checks, checkRecordsAt(story, ids, engine.stateLog.at(-1)!));
    return chat.length - 2;
  };
  const rollbackFrom = (messageId: number) => {
    expect(engine.rollbackTo(engine.boundaryBeforeMessage(messageId) ?? 0)).toEqual({ ok: true, result: "applied" });
    checks = rollbackChecks(checks, messageId);
    chat.splice(messageId);
  };
  const values = () => engine.serialize().blackboard.values;
  return { ids, chat, engine, turn, rollbackFrom, values, checks: () => checks };
};

const story = parseStoryOrThrow(raw());
const missingSeeds = (subject: NormalizedStory, wantPushSuccess: boolean, count: number): string[] => {
  const check = checksById(subject).get("climb")!;
  const found: string[] = [];
  for (let index = 0; index < 2000 && found.length < count; index += 1) {
    const chatId = `chat-${index}`;
    const ids = { chatId, storyId: "climb" };
    const first = Math.floor(checkUnits(ids, 0, check)[0] * 1000) + 1;
    const pushed = Math.floor(pushUnits(ids, 2, check)[0] * 1000) + 1;
    if (first < 500 && (pushed >= 500) === wantPushSuccess) found.push(chatId);
  }
  if (found.length < count) throw new Error("not enough seeds");
  return found;
};

const missesFirst = (subject: NormalizedStory, wantPushSuccess: boolean): string => missingSeeds(subject, wantPushSuccess, 1)[0];

describe("v3.0 60 C2: push a missed public check once", () => {
  beforeEach(() => setPushSwitch(() => true));
  afterAll(() => setPushSwitch(() => true));

  test("the push line folds case, spaces and a trailing stop, and may carry more words", () => {
    expect(isPushLine(PUSH, "Climb")).toBe(true);
    expect(isPushLine(`  i PUSH my luck:   one more try (climb)  and grit my teeth.`, "Climb")).toBe(true);
    expect(isPushLine("I push my luck", "Climb")).toBe(false);
    expect(isPushLine(PUSH, "Swim")).toBe(false);
  });

  test("a push sent after a public miss rolls once more at the next boundary, keyed push:<check>:<boundary>", () => {
    const play = playing(story, missesFirst(story, true));
    play.turn("I climb.", { at_wall: true });
    expect(play.values().climbed).toBe(false);
    expect(play.checks().records.map((record) => record.outcome)).toEqual(["failure"]);
    const message = play.turn(PUSH);
    expect(play.values()[checkPushedKey("climb")]).toBe(2);
    expect(play.values().climbed).toBe(true);
    expect(play.checks().records.map((record) => [record.outcome, record.pushed ?? false])).toEqual([["failure", false], ["success", true]]);
    expect(checkOutcomeBlock(story, play.checks().records, message + 1)).toContain("- Climb: pushes and succeeds.");
  });

  test("once per visit: a second push line changes nothing", () => {
    const play = playing(story, missesFirst(story, false));
    play.turn("I climb.", { at_wall: true });
    play.turn(PUSH);
    const after = { ...play.values() };
    play.turn(PUSH);
    expect(play.values()[checkPushedKey("climb")]).toBe(after[checkPushedKey("climb")]);
    expect(play.values().climbed).toBe(false);
    expect(play.checks().records.filter((record) => record.pushed)).toHaveLength(1);
  });

  test("a push miss names the authored push cost, else the weak cost; with neither it names none", () => {
    const priced = parseStoryOrThrow(raw({ push_cost: "the guards hear you" }));
    const play = playing(priced, missesFirst(priced, false));
    play.turn("I climb.", { at_wall: true });
    const message = play.turn(PUSH);
    expect(checkOutcomeBlock(priced, play.checks().records, message + 1)).toContain("- Climb: pushes and still fails; cost: the guards hear you.");
    const weak = parseStoryOrThrow(raw({ outcome: { quality: "climb_degree", bands: "margin", partial_margin: 5, costs: ["a scraped hand"] } }));
    const weakPlay = playing(weak, missesFirst(weak, false));
    weakPlay.turn("I climb.", { at_wall: true });
    const weakMessage = weakPlay.turn(PUSH);
    expect(checkOutcomeBlock(weak, weakPlay.checks().records, weakMessage + 1)).toContain("- Climb: pushes and still fails; cost: a scraped hand.");
    const bare = playing(story, missesFirst(story, false));
    bare.turn("I climb.", { at_wall: true });
    const bareMessage = bare.turn(PUSH);
    expect(checkOutcomeBlock(story, bare.checks().records, bareMessage + 1)).toMatch(/^- Climb: pushes and still fails\.$/m);
  });

  test("no push for a hidden check, before the miss, with other words, or with the switch off", () => {
    const hidden = parseStoryOrThrow(raw({ narrate: "hidden" }));
    expect(hidden.qualityByKey[checkPushedKey("climb")]).toBeUndefined();
    const quiet = playing(hidden, missesFirst(hidden, true));
    quiet.turn("I climb.", { at_wall: true });
    quiet.turn(PUSH);
    expect(quiet.values().climbed).toBe(false);
    const early = playing(story, missesFirst(story, true));
    early.turn(PUSH, { at_wall: true });
    expect(early.values()[checkPushedKey("climb")]).toBeUndefined();
    const wording = playing(story, missesFirst(story, true));
    wording.turn("I climb.", { at_wall: true });
    wording.turn("I try again, harder.");
    expect(wording.values()[checkPushedKey("climb")]).toBeUndefined();
    setPushSwitch(() => false);
    const off = playing(story, missesFirst(story, true));
    off.turn("I climb.", { at_wall: true });
    off.turn(PUSH);
    expect(off.values()[checkPushedKey("climb")]).toBeUndefined();
    expect(off.values().climbed).toBe(false);
  });

  test("a checkpoint check with when keeps the pushed result for the rest of the visit", () => {
    const base = raw();
    const withWhen = parseStoryOrThrow({ ...base, checkpoints: [{ ...base.checkpoints[0], checks: [{ ...base.transitions[0].check, when: { q: "tried", op: "==", v: true } }] }, base.checkpoints[1]],
      transitions: [{ ...base.transitions[0], check: undefined }] });
    const play = playing(withWhen, missesFirst(withWhen, true));
    play.turn("I climb.", { tried: true });
    expect(play.values().climbed).toBe(false);
    play.turn(PUSH);
    expect(play.values().climbed).toBe(true);
    play.turn("I rest.");
    expect(play.values().climbed).toBe(true);
    expect(play.checks().records.map((record) => [record.outcome, record.pushed ?? false])).toEqual([["failure", false], ["success", true]]);
  });

  test("rollback ≡ replay: swiping the push reply rolls the push back and the replay pushes the same dice; an edited line does not push", () => {
    for (const wantPushSuccess of [true, false]) {
      const subject = parseStoryOrThrow(raw({ push_cost: "noise" }));
      for (const chatId of missingSeeds(subject, wantPushSuccess, 8)) {
        const play = playing(subject, chatId);
        play.turn("I climb.", { at_wall: true });
        const pushMessage = play.turn(PUSH);
        const entry = play.engine.stateLog.at(-1)!;
        expect(rollbackMoved(subject, entry.before.blackboard.values, entry.after.blackboard.values)).toBe(true);
        expect(play.engine.shouldRollbackFromMessage(pushMessage + 1)).toBe(true);
        const kept = { values: { ...play.values() }, records: play.checks().records };
        play.rollbackFrom(pushMessage);
        expect(play.values()[checkPushedKey("climb")]).toBeUndefined();
        expect(play.checks().records.some((record) => record.pushed)).toBe(false);
        play.turn(PUSH);
        expect(play.values()).toEqual(kept.values);
        expect(play.checks().records).toEqual(kept.records);
        play.rollbackFrom(pushMessage);
        play.turn("I look around instead.");
        expect(play.values()[checkPushedKey("climb")]).toBeUndefined();
        expect(play.values().climbed).toBe(false);
      }
    }
  });

  test("the chip: Push with the cost after a public miss, until the player's next message; gone once pushed, never for a hidden check", () => {
    const priced = parseStoryOrThrow(raw({ push_cost: "the guards hear you" }));
    const play = playing(priced, missesFirst(priced, false));
    const chips = () => pushChips(priced, play.engine.serialize(), play.checks().records, play.chat, play.ids, () => true);
    play.turn("I look at the wall.");
    expect(chips()).toEqual([]);
    play.turn("I climb.", { at_wall: true });
    expect(chips()).toEqual([{ key: "climb", label: "Push: Climb (costs the guards hear you)", text: PUSH }]);
    expect(pushChips(priced, play.engine.serialize(), play.checks().records, play.chat, play.ids, () => false)[0].label).toBe("Push: Climb");
    play.chat.push({ is_user: true, mes: "I sit down.", name: "You" });
    expect(chips()).toEqual([]);
    play.chat.pop();
    play.turn(PUSH);
    expect(chips()).toEqual([]);
    const hidden = parseStoryOrThrow(raw({ narrate: "hidden" }));
    const quiet = playing(hidden, missesFirst(hidden, false));
    quiet.turn("I climb.", { at_wall: true });
    expect(pushChips(hidden, quiet.engine.serialize(), quiet.checks().records, quiet.chat, quiet.ids, () => true)).toEqual([]);
  });

  test("validation: push_cost is text of at most 120 characters on a public check only, and when/needs may not read the pushed key", () => {
    expect(parseStory(raw({ push_cost: "the guards hear you" }))).not.toBeInstanceOf(Array);
    expect(JSON.stringify(parseStory(raw({ push_cost: "" })))).toMatch(/push_cost is text/);
    expect(JSON.stringify(parseStory(raw({ push_cost: "x", narrate: "hidden" })))).toMatch(/only a public check can be pushed/);
    expect(story.qualityByKey[checkPushedKey("climb")]).toMatchObject({ type: "int", source: "code" });
  });
});
