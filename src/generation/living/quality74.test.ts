import { readFileSync } from "fs";
import { join } from "path";
import { parseStoryOrThrow, type Checkpoint, type NormalizedStory, type TalkControl } from "@engine/index";
import { buildStallRequest, fitStallRequest, type StallLeaf } from "@judge/extraction";
import { judgeSizeIssues } from "@judge/questions";
import { buildDirectorCriticRequest, directorCriticVerdict, readDirectorCritic } from "@judge/livingCritic";
import type { JudgeAnswer } from "@judge/types";
import { buildDivergenceRequest, divergenceScene, nextBranchId } from "./divergence";
import { LIVING_BRANCH_EXPIRY, reopenRetired, retireBranch, retirementDue } from "./expiry";
import { foldOps, livingRaw } from "./fold";
import { speechActRubric } from "./guard";
import { buildBranchOps, checkDirectorOps } from "./plan";
import { renderBranchPrompt, renderDirectorCriticPrompt } from "./prompt";
import { inheritsTalk, livingTalkControl, pruneTalk } from "./talk";
import { createLivingState, type DirectorDraft, type LivingOp, type LivingRuntimeState } from "./types";

const raw = (): Record<string, unknown> => JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/living-hybrid.story.json"), "utf8"));

const draft = (rubric: string): DirectorDraft => ({
  anchor: { name: "Into the Reeds", objective: "A boat waits in the reeds below the mill.", tension: "stirring", snapshot: {}, final: false },
  opensWhen: { kind: "new", key: "reeds", rubric }, newQualities: [], buildsOn: null, newChapter: false, reason: "test",
});

const branched = (rubric = "Has the party reached the boat in the reeds?") => {
  const base = raw();
  const story = parseStoryOrThrow(base) as NormalizedStory;
  const built = buildBranchOps(story, "mill", "ford", nextBranchId(story), draft(rubric));
  return { base, story, built };
};

describe("v3.0 74 C-living 1: branch gates are observable states, read by the judge", () => {
  it("names a speech act or intent about the player, never an observable state", () => {
    for (const rubric of ["Is the player asking about the boat?", "Does {{user}} want to leave?", "Has Max told the miller about the debt?", "Is the player still pursuing the dog?", "Did you ask for help?"]) {
      expect([rubric, speechActRubric(rubric, ["Max"])]).toEqual([rubric, true]);
    }
    for (const rubric of ["Has the party reached the boat?", "Did the player go into the reeds?", "Is the miller at the ford?", "Did Ysolde say anything about the light?", "Does the player hold the key?"]) {
      expect([rubric, speechActRubric(rubric, ["Max"])]).toEqual([rubric, false]);
    }
  });

  it("checkDirectorOps refuses a speech-act rubric and passes an observable one; the gate quality is a judged choice", () => {
    const asked = branched("Is the player asking about the boat?");
    const refused = checkDirectorOps({ raw: asked.base, story: asked.story, frontierId: "mill", ops: asked.built.ops, values: {}, latched: {}, convergeTo: "ford", playerNames: ["Max"] });
    expect(refused.issues.join(" ")).toMatch(/observable state/);
    const seen = branched();
    expect(checkDirectorOps({ raw: seen.base, story: seen.story, frontierId: "mill", ops: seen.built.ops, values: {}, latched: {}, convergeTo: "ford" }).issues).toEqual([]);
    expect(seen.built.ops.find((op) => op.kind === "add-quality")).toMatchObject({ quality: { read_as: "choice", type: "bool", source: "extractor", latching: true } });
  });

  it("the branch prompt asks for an observable rubric and names stale premises", () => {
    const prompt = renderBranchPrompt({
      title: "T", premise: "P", cast: [], path: [], frontier: { id: "mill", name: "Mill", objective: "Work" }, canon: "", openThreads: [], resolvedThreads: [], plans: [], refused: null,
      qualities: [], tension: { suggested: "calm", current: null }, chapter: { number: 1, anchorsIn: 0, size: [3, 5], mayClose: false }, ending: { finalAllowed: false, finalRequired: false },
    }, { recent: ["Max: I go."], exits: [], convergeTo: { name: "Ford", objective: "Cross" }, why: "test" });
    expect(prompt).not.toMatch(/Is the player \.\.\.\?/);
    expect(prompt).toMatch(/observable state/);
    expect(prompt).toMatch(/already used/);
  });
});

describe("v3.0 74 C-living 2: retirement is an op like the others", () => {
  const applied = (): { story: NormalizedStory; living: LivingRuntimeState } => {
    const { base, built } = branched();
    const ops: LivingOp[] = built.ops.map((op, index) => ({ ...op, id: `liv_p1:${index}`, boundary: 3, messageId: 6, proposalId: "liv_p1" }));
    const living: LivingRuntimeState = { ...createLivingState(), authored: { raw: base, hash: "h" }, ops, divergence: { checkpointId: "mill", streak: 0, lastBoundary: 3, lastTurn: 5, last: null, branchedFrom: ["mill"] } };
    return { story: parseStoryOrThrow(livingRaw(living) as Record<string, unknown>) as NormalizedStory, living };
  };

  it("is due after the expiry at the branch's checkpoint, never once the stub was visited", () => {
    const { story, living } = applied();
    expect(retirementDue(story, living, { activeId: "mill", boundary: 3 + LIVING_BRANCH_EXPIRY - 1, visited: [] })).toBeNull();
    expect(retirementDue(story, living, { activeId: "mill", boundary: 3 + LIVING_BRANCH_EXPIRY, visited: [] })).toMatchObject({ stubId: "liv_b1_way", from: "mill" });
    expect(retirementDue(story, living, { activeId: "mill", boundary: 3 + LIVING_BRANCH_EXPIRY, visited: ["liv_b1_way"] })).toBeNull();
    expect(retirementDue(story, living, { activeId: "ford", boundary: 100, visited: [] })).toBeNull();
    const outrun = { ...living, divergence: { ...living.divergence!, outrun: { checkpointId: "mill", stubId: "liv_b1_way", reason: "gone" } } };
    expect(retirementDue(story, outrun, { activeId: "mill", boundary: 4, visited: [] })).toMatchObject({ why: "gone" });
  });

  it("folds the stub and its edges away, keeps the value, frees the checkpoint and the next branch id; dropping the op restores the mark", () => {
    const { story, living } = applied();
    const retired = retireBranch(living, { stubId: "liv_b1_way", from: "mill", why: "test" }, { boundary: 30, messageId: 60 });
    const folded = parseStoryOrThrow(livingRaw(retired) as Record<string, unknown>) as NormalizedStory;
    expect(folded.checkpointById.liv_b1_way).toBeUndefined();
    expect(folded.outgoingByCheckpoint.mill.map((transition) => transition.to)).toEqual(story.outgoingByCheckpoint.mill.map((transition) => transition.to).filter((to) => to !== "liv_b1_way"));
    expect(folded.qualities.some((quality) => quality.key.startsWith("liv_b1_"))).toBe(true);
    expect(retired.divergence?.branchedFrom).toEqual([]);
    expect(nextBranchId(folded)).toBe("liv_b2");
    const op = retired.ops.at(-1) as LivingOp;
    expect(reopenRetired(retired, [op]).divergence?.branchedFrom).toEqual(["mill"]);
    expect(foldOps(raw(), [])).toEqual(raw());
  });
});

describe("v3.0 74 C-living 3: the stall judge gets an input that fits", () => {
  const leaves: StallLeaf[] = [{ q: "reeds", rubric: "Has the party reached the reeds?", type: "bool", op: "==", v: true }];
  const window = (count: number, chars: number) => Array.from({ length: count }, (_, index) => ({ id: index, speaker: index % 2 ? "Max" : "Narrator", text: `${index} ${"w".repeat(chars)}` }));

  it("keeps the newest messages that fit, says how many were left out, and never truncates a message", () => {
    const long = window(260, 650);
    expect(judgeSizeIssues(buildStallRequest(leaves, long)).length).toBeGreaterThan(0);
    const fitted = fitStallRequest(leaves, long);
    expect(fitted).not.toBeNull();
    expect(judgeSizeIssues(fitted!.request)).toEqual([]);
    expect(fitted!.dropped).toBeGreaterThan(0);
    expect(fitted!.window.at(-1)).toEqual(long.at(-1));
    expect(fitted!.window.length + fitted!.dropped).toBe(long.length);
    expect(judgeSizeIssues(buildStallRequest(leaves, long.slice(fitted!.dropped - 1))).length).toBeGreaterThan(0);
  });

  it("a window that already fits is sent whole; an empty window has nothing to send", () => {
    const short = window(6, 200);
    expect(fitStallRequest(leaves, short)).toMatchObject({ dropped: 0, request: buildStallRequest(leaves, short) });
    expect(fitStallRequest(leaves, [])).toBeNull();
  });
});

describe("v3.0 74 C-living 4: the divergence question knows where the scene is", () => {
  it("adds the checkpoint's objective and the party's location; without them the request is unchanged", () => {
    const story = parseStoryOrThrow(raw()) as NormalizedStory;
    const here = divergenceScene(story, "mill", { location: "the mill yard" });
    expect(here).toEqual({ name: story.checkpointById.mill.name, objective: story.checkpointById.mill.objective, location: "the mill yard" });
    const exits = [{ id: "exit_1", text: "Ford: cross" }];
    const window = [{ speaker: "Max", text: "I go.", player: true }];
    expect(buildDivergenceRequest(exits, window, "Max", here).state).toMatchObject({ current_scene: here });
    expect(buildDivergenceRequest(exits, window, "Max")).toEqual(buildDivergenceRequest(exits, window, "Max", null));
    expect(buildDivergenceRequest(exits, window, "Max").state).not.toHaveProperty("current_scene");
    expect(divergenceScene(story, "mill", {})).not.toHaveProperty("location");
  });
});

describe("v3.0 74 C-living 6: stale premises and members off stage", () => {
  const critic = { player: "Max", cast: ["Miller"], frontier: "Mill", facts: ["The flare was fired."], threads: [], name: "The Flare", objective: "The flare lights the sky." };
  const answers = (stale?: number): Record<string, JudgeAnswer> => ({
    playerAct: { type: "noul", noul: 0.1 }, contradicts: { type: "noul", noul: 0.1 }, outcomeName: { type: "noul", noul: 0.1 }, newPerson: { type: "noul", noul: 0.1 },
    followsThread: { type: "noul", noul: 0.9 }, ...(stale === undefined ? {} : { stale: { type: "noul", noul: stale } }),
  });

  it("the judged critic asks about stale premises only when it sees the recent lines, and refuses a sure one", () => {
    expect(buildDirectorCriticRequest(critic).questions).not.toHaveProperty("stale");
    expect(buildDirectorCriticRequest({ ...critic, recent: ["Max: I fire the flare."] }).questions).toHaveProperty("stale");
    expect(directorCriticVerdict(readDirectorCritic(answers())!).pass).toBe(true);
    expect(directorCriticVerdict(readDirectorCritic(answers(0.5))!).pass).toBe(true);
    expect(directorCriticVerdict(readDirectorCritic(answers(0.9))!).issues.join(" ")).toMatch(/already used up/);
    expect(renderDirectorCriticPrompt({ premise: "P", canon: "", frontier: "Mill", name: "N", objective: "O", player: "Max", cast: [], recent: ["Max: I fire the flare."] }))
      .toMatch(/stale premise/);
  });

  it("a stub's talk control drops members who are not present, and still counts as inherited", () => {
    const control: TalkControl = {
      speakers: [{ member: "miller" }, { member: "narrator" }], lead: "miller", director: { instruction: "Let Miller answer first." },
      spotlight: { members: ["miller"] }, address_player: { after_player_turns: 2, by: ["miller"] },
    };
    const source = { id: "mill", name: "Mill", objective: "Work", type: "anchor", talk_control: control } as Checkpoint;
    const pruned = livingTalkControl(source, undefined, ["miller", "Miller"]);
    expect(pruned).toMatchObject({ speakers: [{ member: "narrator" }], director: true, spotlight: { members: [] }, address_player: { by: "relevant_member" } });
    expect(pruned.lead).toBeUndefined();
    const expected = livingTalkControl(source, undefined);
    expect(inheritsTalk({ ...source, id: "liv_b1_way", talk_control: pruned }, expected)).toBe(true);
    expect(inheritsTalk({ ...source, id: "liv_b1_way", talk_control: expected }, expected)).toBe(true);
    expect(inheritsTalk({ ...source, id: "liv_b1_way", talk_control: { ...expected, lead: "stranger" } }, expected)).toBe(false);
    expect(pruneTalk(control, [])).toBe(control);
  });
});
