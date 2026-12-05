import { readFileSync } from "fs";
import { join } from "path";
import { parseStoryOrThrow, type NormalizedStory } from "@engine/index";
import type { ModelCall } from "@extraction/modelRoute";
import type { JudgeAnswer, JudgeRequest } from "@judge/types";
import { buildDirectorCriticRequest, directorCriticVerdict, readDirectorCritic } from "@judge/livingCritic";
import { newOpenings, runBranch, type BranchRun } from "./direct";
import { renderDirectorCriticPrompt, type DirectorInput } from "./prompt";

const raw = (): Record<string, unknown> => JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/living-hybrid.story.json"), "utf8"));

const RUBRIC = "Has the party reached the boat in the reeds?";
const draft = JSON.stringify({ name: "Into the Reeds", objective: "A boat waits in the reeds below the mill.", tension: "stirring", opens_when: { new: { key: "reeds", rubric: RUBRIC } } });

const scripted = (answers: string[]): ModelCall & { prompts: string[] } => {
  const prompts: string[] = [];
  const call: ModelCall = async (prompt) => { prompts.push(prompt); return { text: answers.shift() ?? "", finish: "stop" }; };
  return Object.assign(call, { prompts });
};

const judgeAnswering = (alreadyOpen: number) => {
  const requests: JudgeRequest[] = [];
  const judge = async (request: JudgeRequest): Promise<Record<string, JudgeAnswer>> => {
    requests.push(request);
    const noul = (value: number): JudgeAnswer => ({ type: "noul", noul: value });
    return {
      playerAct: noul(0.1), contradicts: noul(0.1), outcomeName: noul(0.1), newPerson: noul(0.1), followsThread: noul(0.9),
      ...("stale" in request.questions ? { stale: noul(0.1) } : {}),
      ...("alreadyOpen" in request.questions ? { alreadyOpen: noul(alreadyOpen) } : {}),
    };
  };
  return Object.assign(judge, { requests });
};

const run = (recent: string[], judgeCritic?: BranchRun["judgeCritic"]): BranchRun => {
  const base = raw();
  const story = parseStoryOrThrow(base) as NormalizedStory;
  const input: DirectorInput = {
    title: story.title, premise: "A mill above a river ford.", cast: [{ name: "Miller" }], path: ["Mill"],
    frontier: { id: "mill", name: "Mill", objective: "Reach the ford." }, canon: "", openThreads: [], resolvedThreads: [], plans: [], refused: null,
    qualities: [], tension: { suggested: "stirring", current: null }, chapter: { number: 1, anchorsIn: 0, size: [2, 3], mayClose: false },
    ending: { finalAllowed: false, finalRequired: false }, ...(recent.length ? { recent } : {}),
  };
  return {
    story, raw: base, frontierId: "mill", targetId: "ford", branchId: "liv_b1", values: {}, latched: {}, input,
    guard: { playerNames: ["Max"], restatesSecret: () => false }, critic: true,
    context: { recent, exits: [], convergeTo: { name: "Ford", objective: "Cross the ford." }, why: "the party left the road" },
    ...(judgeCritic ? { judgeCritic } : {}),
  };
};

const ask = { role: "authoring" as const, pass: "living" as const };
const AT_THE_BOAT = ["Miller: The boat is right here in the reeds.", "Max: I climb into it."];

describe("v3.0 81.5a: a branch whose way in already holds in the scene is refused by the critic", () => {
  it("the judged critic is asked whether the latest lines already show the way in, and a sure yes refuses the draft twice over", async () => {
    const judge = judgeAnswering(0.95);
    const outcome = await runBranch(run(AT_THE_BOAT, judge), scripted([draft, draft]), ask);
    expect(judge.requests[0].state.next_scene).toMatchObject({ opens_when: [RUBRIC] });
    expect(judge.requests[0].questions).toHaveProperty("alreadyOpen");
    expect(outcome.status).toBe("refused");
    expect(outcome.status === "refused" && outcome.refusal.stage).toBe("critic");
    expect(outcome.status === "refused" && outcome.issues.join(" ")).toMatch(/way in already holds/);
  });

  it("a way in the scene has not reached yet passes", async () => {
    const outcome = await runBranch(run(AT_THE_BOAT, judgeAnswering(0.2)), scripted([draft]), ask);
    expect(outcome.status).toBe("ok");
  });

  it("the model critic sees the way in and the rule when it gets the latest lines", async () => {
    const model = scripted([draft, JSON.stringify({ pass: true, issues: [] })]);
    const outcome = await runBranch(run(AT_THE_BOAT), model, ask);
    expect(outcome.status).toBe("ok");
    expect(model.prompts[1]).toContain(`It opens when:\n- ${RUBRIC}`);
    expect(model.prompts[1]).toMatch(/already show what it opens when as true/);
  });

  it("control: without the latest lines neither critic asks, so calibration requests are unchanged", async () => {
    const judge = judgeAnswering(0.95);
    expect((await runBranch(run([], judge), scripted([draft]), ask)).status).toBe("ok");
    expect(judge.requests[0].questions).not.toHaveProperty("alreadyOpen");
    expect(judge.requests[0].state.next_scene).not.toHaveProperty("opens_when");
    const critic = { player: "Max", cast: [], frontier: "Mill", facts: [], threads: [], name: "N", objective: "O", opensWhen: [RUBRIC] };
    expect(buildDirectorCriticRequest(critic).questions).not.toHaveProperty("alreadyOpen");
    expect(renderDirectorCriticPrompt({ premise: "P", canon: "", frontier: "Mill", name: "N", objective: "O", player: "Max", cast: [], opensWhen: [RUBRIC] })).not.toContain("It opens when");
  });

  it("control: a reused gate is not a new way in; an unanswered question reads as before", () => {
    expect(newOpenings({ anchor: { name: "N", objective: "O", tension: "calm", snapshot: {}, final: false }, opensWhen: { kind: "reuse", gate: { q: "x", op: "==", v: true } },
      alsoOpensWhen: [{ kind: "new", key: "k", rubric: "R?" }], newQualities: [], buildsOn: null, newChapter: false, reason: "r" })).toEqual(["R?"]);
    const read = readDirectorCritic({ playerAct: { type: "noul", noul: 0.1 }, contradicts: { type: "noul", noul: 0.1 }, outcomeName: { type: "noul", noul: 0.1 },
      newPerson: { type: "noul", noul: 0.1 }, followsThread: { type: "noul", noul: 0.9 } });
    expect(read).not.toHaveProperty("alreadyOpen");
    expect(directorCriticVerdict(read!).pass).toBe(true);
  });
});
