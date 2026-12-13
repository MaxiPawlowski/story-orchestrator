import { readFileSync } from "fs";
import { join } from "path";
import { parseStoryOrThrow, type NormalizedStory } from "@engine/index";
import type { ModelCall } from "@extraction/modelRoute";
import { buildNameIndex, knownNameCheck, unknownNames } from "@memory/index";
import { runBranch, type BranchRun } from "./direct";
import { DIRECTOR_NAMES_UNKNOWN, guardDraft } from "./guard";
import type { DirectorInput } from "./prompt";

const raw = (): Record<string, unknown> => JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/living-hybrid.story.json"), "utf8"));

const draftNaming = (objective: string) => JSON.stringify({ name: "Into the Reeds", objective, tension: "stirring",
  opens_when: { new: { key: "reeds", rubric: "Has the party reached the boat in the reeds?" } } });

const scripted = (answers: string[]): ModelCall & { prompts: string[] } => {
  const prompts: string[] = [];
  const call: ModelCall = async (prompt) => { prompts.push(prompt); return { text: answers.shift() ?? "", finish: "stop" }; };
  return Object.assign(call, { prompts });
};

const index = buildNameIndex(["A mill above a river ford. The Miller keeps the wheel; Sister Wren tends the shrine."],
  [{ text: "I ask about Sister Wren.", user: true }, { text: "Miller: Ask Captain Hollis at the docks.", user: false }]);
const namesUnknown = (texts: readonly string[]) => unknownNames(texts, knownNameCheck(index, ["The canon: the party crossed to Reedmarsh."]));

const run = (): BranchRun => {
  const base = raw();
  const story = parseStoryOrThrow(base) as NormalizedStory;
  const input: DirectorInput = {
    title: story.title, premise: "A mill above a river ford.", cast: [{ name: "Miller" }], path: ["Mill"],
    frontier: { id: "mill", name: "Mill", objective: "Reach the ford." }, canon: "", openThreads: [], resolvedThreads: [], plans: [], refused: null,
    qualities: [], tension: { suggested: "stirring", current: null }, chapter: { number: 1, anchorsIn: 0, size: [2, 3], mayClose: false },
    ending: { finalAllowed: false, finalRequired: false },
  };
  return {
    story, raw: base, frontierId: "mill", targetId: "ford", branchId: "liv_b1", values: {}, latched: {}, input,
    guard: { playerNames: ["Max"], restatesSecret: () => false, namesUnknown }, critic: false,
    context: { recent: [], exits: [], convergeTo: { name: "Ford", objective: "Cross the ford." }, why: "the party left the road" },
  };
};

const ask = { role: "authoring" as const, pass: "living" as const };

describe("v3.0 88 A5 (+ 47 D5): the director may name only what a story source or settled memory knows", () => {
  it("knows authored names, names the player used, canon names; a name only a reply used is unknown", () => {
    expect(namesUnknown(["Sister Wren waits at the shrine; the road to Reedmarsh is open."])).toEqual([]);
    expect(namesUnknown(["Captain Hollis waits at the docks."])).toEqual(["Captain Hollis"]);
  });

  it("guardDraft refuses an objective naming an unknown proper noun, never a title-cased checkpoint name", () => {
    const draft = { anchor: { name: "The Drowned Lantern", objective: "Captain Hollis signals from the docks." }, opensWhen: { kind: "pace" }, newQualities: [] } as never;
    const issues = guardDraft(draft, { playerNames: ["Max"], restatesSecret: () => false, namesUnknown });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain(DIRECTOR_NAMES_UNKNOWN);
    expect(issues[0]).toContain("'Captain Hollis'");
    expect(guardDraft(draft, { playerNames: ["Max"], restatesSecret: () => false })).toEqual([]);
  });

  it("a scripted director that names the unknown captain is retried with the issue, and the second draft lands", async () => {
    const model = scripted([draftNaming("Captain Hollis waits by the boat in the reeds."), draftNaming("A boat waits in the reeds below the mill.")]);
    const outcome = await runBranch(run(), model, ask);
    expect(outcome.status).toBe("ok");
    expect(outcome.attempts).toBe(2);
    expect(model.prompts[1]).toContain(DIRECTOR_NAMES_UNKNOWN);
  });
});
