import type { TalkControl } from "@engine/index";
import type { JudgeDirectorDecision } from "@judge/index";
import type { TalkCandidate } from "@talk/index";
import { decideChain, decideFirst, type FirstVoiceAsk } from "./talkDecide";
import type { DirectorHost } from "./talkDirector";

const candidates: TalkCandidate[] = [{ rosterId: "a", name: "Arin", weight: 1 }, { rosterId: "b", name: "Bera", weight: 1 }, { rosterId: "c", name: "Cole", weight: 1 }];
const later = <T,>(ms: number, value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), ms); });

const host = (judge: { ms: number; pick: string | null }, director: { ms: number; pick: string }) => {
  const calls = { judge: 0, director: 0, aborted: 0, order: [] as string[] };
  const value: DirectorHost = {
    getCheckpointInfo: () => ({ name: "Hall", objective: "Talk.", storyTitle: "T" }),
    getPlayerName: () => "Max",
    judgeDirector: async () => {
      calls.judge += 1;
      const decision: JudgeDirectorDecision | null = judge.pick ? { kind: "member", rosterId: judge.pick, confidence: 0.9, via: "choice" } as JudgeDirectorDecision : null;
      const answer = await later(judge.ms, decision);
      calls.order.push("judge-answered");
      return answer;
    },
    callDirector: (_prompt, signal) => {
      calls.director += 1;
      calls.order.push("director-started");
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(`SPEAKER: ${director.pick}`), director.ms);
        signal.addEventListener("abort", () => { calls.aborted += 1; clearTimeout(timer); reject(new Error("aborted")); });
      });
    },
  };
  return { value, calls };
};

const ask = (control: TalkControl, pool: TalkCandidate[], skip: boolean, lastText = "What now?"): FirstVoiceAsk => ({
  control, candidates: pool, window: [{ speaker: "Max", text: lastText, isUser: true }], handBack: false, sceneWork: true, leadPreferred: false,
  lastText, skip, breakerOpen: false, fallback: (rest, source) => ({ kind: "member", rosterId: rest[0].rosterId, name: rest[0].name, source }),
});

describe("v3.0 38 R2: the director runs only when needed, beside the judge", () => {
  const directed: TalkControl = { director: true };

  it("one candidate is the rules pick: no judge, no director", async () => {
    const env = host({ ms: 5, pick: "a" }, { ms: 5, pick: "Arin" });
    const decision = await decideFirst(env.value, ask(directed, [candidates[0]], true));
    expect(decision).toEqual({ kind: "member", rosterId: "a", name: "Arin", source: "rules" });
    expect(env.calls).toMatchObject({ judge: 0, director: 0 });
  });

  it("a judge that answers first wins and the director is cancelled", async () => {
    const env = host({ ms: 5, pick: "b" }, { ms: 45, pick: "Cole" });
    const decision = await decideFirst(env.value, ask(directed, candidates, true));
    expect(decision).toMatchObject({ rosterId: "b", source: "judge" });
    expect(env.calls).toMatchObject({ judge: 1, director: 1, aborted: 1 });
  });

  it("a silent judge does not hold the director back: both start together", async () => {
    const env = host({ ms: 30, pick: null }, { ms: 40, pick: "Cole" });
    const decision = await decideFirst(env.value, ask(directed, candidates, true));
    expect(decision).toMatchObject({ rosterId: "c", source: "director" });
    expect(env.calls.order).toEqual(["director-started", "judge-answered"]);
  });

  it("control: switch off keeps the series (judge, then director)", async () => {
    const env = host({ ms: 20, pick: null }, { ms: 5, pick: "Cole" });
    const decision = await decideFirst(env.value, ask(directed, candidates, false));
    expect(decision).toMatchObject({ rosterId: "c", source: "director" });
    expect(env.calls.order).toEqual(["judge-answered", "director-started"]);
  });

  it("a player line naming one member is decided without the director", async () => {
    const env = host({ ms: 5, pick: null }, { ms: 5, pick: "Cole" });
    const decision = await decideFirst(env.value, ask(directed, candidates, true, "Bera, what do you think?"));
    expect(decision).toMatchObject({ rosterId: "b", source: "mention" });
    expect(env.calls.director).toBe(0);
  });

  it("silence allowed keeps the judge even with one candidate", async () => {
    const env = host({ ms: 5, pick: "a" }, { ms: 5, pick: "Arin" });
    await decideFirst(env.value, ask({ director: true, allow_silence: true }, [candidates[0]], true));
    expect(env.calls).toMatchObject({ judge: 1, director: 0 });
  });

  it("a chain step with one fresh voice left is the rules pick when the director would have run", async () => {
    const env = host({ ms: 5, pick: null }, { ms: 5, pick: "Arin" });
    expect(await decideChain(env.value, ask(directed, [candidates[0]], true), true)).toMatchObject({ rosterId: "a", source: "rules" });
    expect(env.calls).toMatchObject({ judge: 0, director: 0 });
    expect(await decideChain(env.value, ask({}, [candidates[0]], true), true)).toBeNull();
  });

  it("a chain step with several voices runs judge and director together", async () => {
    const env = host({ ms: 30, pick: null }, { ms: 20, pick: "Bera" });
    const decision = await decideChain(env.value, ask(directed, candidates, true), true);
    expect(decision).toMatchObject({ rosterId: "b", source: "director" });
    expect(env.calls.order[0]).toBe("director-started");
  });
});
