import { readFileSync } from "fs";
import { join } from "path";
import { chanceSeed, seededStream } from "@engine/chance";
import { parseStoryOrThrow, type NormalizedStory } from "@engine/index";
import {
  buildCandidates, CANDIDATE_CAP, CANDIDATE_WEIGHTS, candidateIssues, candidateLine, choiceFor, choiceShown, choiceSince, chooseCandidate, dropChoicesAfter,
  NO_CANDIDATE_REASON, QUEST_ENDED_TEXT, retainChoices, scoreCandidates, type CandidateSources, type ChooseInput, type DirectorChoice,
} from "./candidates";
import { parseDirectorDraft } from "./parse";
import { buildDirectorOps, checkDirectorOps, planChapter } from "./plan";
import { CHOICE_WITH_SCENE, renderDirectorPrompt, type DirectorInput } from "./prompt";
import { sanitizeLivingState } from "./sanitize";

const span = { messageId: 5, revision: "r1", span: [0, 12] as [number, number] };
const same = (text: string) => text;
const ids = { chatId: "chat-1", storyId: "lantern-coast-living" };

const sources = (patch: Partial<CandidateSources> = {}): CandidateSources => ({ consequences: [], relationships: [], afterPeak: false, ...patch });

const input = (patch: Partial<ChooseInput> = {}): ChooseInput => ({
  ids, frontierId: "liv_2", plannedAt: 6, messageId: 12, since: 2, sources: sources(), unknownNames: [], scrub: same, prior: [], ...patch,
});

const playerAct = { boundary: 4, id: "resolution:harbour", label: "The harbour quest closed: the boats stay in", causes: [{ boundary: 4, ref: "boats_kept", playerSpan: span }] };
const worldAct = { boundary: 5, id: "consequence:tide:high:flood", label: "The tide quest (high): the lower street floods", causes: [] };
const trust = { holder: "Maren", toward: "the player", axis: "trust", steps: 3 };

describe("v3.0 51 candidate list", () => {
  it("builds one candidate per source, in author words, and drops a relationship that moved less than 2 steps", () => {
    const seeds = buildCandidates(sources({ consequences: [playerAct], relationships: [trust, { ...trust, holder: "Tobin", steps: 1 }], afterPeak: true }), [], same);
    expect(seeds.map((seed) => seed.kind)).toEqual(["consequence", "relationship", "recover"]);
    expect(seeds[0].text).toBe("The harbour quest closed: the boats stay in (the player's own act led to this)");
    expect(seeds[1].text).toBe("Maren's trust toward the player rose by 3 steps");
  });

  it("enters a resolution whose label restates a held secret as 'a quest ended', without the label", () => {
    const scrub = (text: string) => text.replace("the boats stay in", "").trim();
    const [seed] = buildCandidates(sources({ consequences: [playerAct] }), [], scrub);
    expect(seed.text.startsWith(QUEST_ENDED_TEXT)).toBe(true);
    expect(seed.text).not.toContain("boats");
  });

  it("drops every candidate naming an entity the player has not met (0 leaks)", () => {
    const leaks = Array.from({ length: 40 }, (_, index) => {
      const name = `Stranger${index}`;
      const seeds = buildCandidates(sources({
        consequences: [{ ...playerAct, label: `${name}'s errand closed` }], relationships: [{ ...trust, holder: name }, { ...trust, toward: name }], afterPeak: index % 2 === 0,
      }), [name], same);
      return seeds.filter((seed) => seed.text.includes(name)).length;
    });
    expect(leaks.reduce((sum, count) => sum + count, 0)).toBe(0);
  });

  it("keeps at most 6 candidates", () => {
    const relationships = Array.from({ length: 10 }, (_, index) => ({ ...trust, holder: `M${index}` }));
    expect(scoreCandidates(buildCandidates(sources({ relationships, afterPeak: true }), [], same), []).length).toBe(CANDIDATE_CAP);
  });
});

describe("v3.0 51 score table (fixed weights)", () => {
  const table: Array<[string, CandidateSources, string]> = [
    ["player cause beats pure pace", sources({ consequences: [playerAct], afterPeak: true }), "consequence"],
    ["player cause beats a big relationship move", sources({ consequences: [playerAct], relationships: [{ ...trust, steps: 8 }] }), "consequence"],
    ["a world consequence beats pure pace", sources({ consequences: [worldAct], afterPeak: true }), "consequence"],
    ["a 4-step relationship move beats a world consequence", sources({ consequences: [worldAct], relationships: [{ ...trust, steps: 4 }] }), "relationship"],
    ["a 2-step relationship move beats pure pace", sources({ relationships: [{ ...trust, steps: -2 }], afterPeak: true }), "relationship"],
  ];
  it.each(table)("%s", (_name, given, kind) => {
    const choice = chooseCandidate(input({ sources: given }));
    expect(choice.candidates.find((candidate) => candidate.id === choice.chosen)?.kind).toBe(kind);
  });

  it("a candidate with a player cause outranks a pure-pace one on every row it appears in", () => {
    const rows = table.map(([, given]) => scoreCandidates(buildCandidates(given, [], same), []));
    rows.forEach((row) => {
      const player = row.find((candidate) => candidate.cause.some((cause) => cause.playerSpan));
      const pace = row.find((candidate) => candidate.kind === "recover");
      if (player && pace) expect(player.score).toBeGreaterThan(pace.score);
    });
  });

  it("penalises the kind chosen among the last 3 turning points", () => {
    const prior: DirectorChoice[] = [1, 2].map((plannedAt) => chooseCandidate(input({ frontierId: `liv_p${plannedAt}`, plannedAt, sources: sources({ consequences: [worldAct] }) })));
    const choice = chooseCandidate(input({ sources: sources({ consequences: [worldAct], relationships: [{ ...trust, steps: 2 }] }), prior }));
    const consequence = choice.candidates.find((candidate) => candidate.kind === "consequence");
    expect(consequence?.repeats).toBe(2);
    expect(consequence?.score).toBeCloseTo(0.7 - 2 * CANDIDATE_WEIGHTS.repeat);
    expect(choice.candidates.find((candidate) => candidate.id === choice.chosen)?.kind).toBe("relationship");
  });

  it("adds the focus weight to a candidate touching the scene test's thread", () => {
    const [plain] = scoreCandidates(buildCandidates(sources({ consequences: [worldAct] }), [], same), []);
    const [focused] = scoreCandidates(buildCandidates(sources({ consequences: [worldAct] }), [], same), [], "the flooded street");
    expect(focused.score - plain.score).toBeCloseTo(CANDIDATE_WEIGHTS.focus);
  });

  it("records no choice and the neutral reason when there is no candidate", () => {
    const choice = chooseCandidate(input());
    expect(choice).toMatchObject({ chosen: null, candidates: [], reasons: [NO_CANDIDATE_REASON] });
  });
});

const recordedInputs = (): ChooseInput[] => Array.from({ length: 20 }, (_, index) => {
  const random = seededStream(chanceSeed(["v30-51-replay", index]));
  const relationships = Array.from({ length: Math.floor(random() * 4) }, (_, at) => ({ ...trust, holder: `M${at}`, steps: 2 + Math.floor(random() * 2) }));
  const consequences = random() < 0.4 ? [random() < 0.5 ? playerAct : worldAct] : [];
  return input({ ids: { chatId: `chat-${index % 3}`, storyId: "s" }, frontierId: `liv_${index}`, plannedAt: index * 2, sources: sources({ consequences, relationships, afterPeak: random() < 0.5 }) });
});

describe("v3.0 51 D floor: the same frontier, values and seed give the same choice", () => {
  const GOLDEN = join(process.cwd(), "test/goldens/director-choice/replay-20.json");

  it("20 recorded director inputs replay to the recorded choice (100%)", () => {
    const run = recordedInputs().map((given) => ({ frontierId: given.frontierId, chosen: chooseCandidate(given).chosen, unit: chooseCandidate(given).unit }));
    expect(run).toEqual(JSON.parse(readFileSync(GOLDEN, "utf8")));
    expect(recordedInputs().map((given) => chooseCandidate(given))).toEqual(recordedInputs().map((given) => chooseCandidate(given)));
  });

  it("breaks a tie with the seeded draw, never Math.random", () => {
    const spy = jest.spyOn(Math, "random");
    const tied = sources({ relationships: [{ ...trust, holder: "A" }, { ...trust, holder: "B" }, { ...trust, holder: "C" }] });
    const picks = new Set(Array.from({ length: 30 }, (_, index) => chooseCandidate(input({ ids: { chatId: `chat-${index}`, storyId: "s" }, sources: tied })).chosen));
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(picks.size).toBeGreaterThan(1);
    expect(chooseCandidate(input({ sources: tied })).reasons[1]).toMatch(/^seeded tie-break among w1, w2, w3$/);
  });
});

describe("v3.0 51 frozen record", () => {
  const records = [chooseCandidate(input({ frontierId: "liv_1", plannedAt: 2 })), chooseCandidate(input({ frontierId: "liv_2", plannedAt: 5 })), chooseCandidate(input({ frontierId: "liv_3", plannedAt: 8 }))];

  it("finds the record of a frontier, the boundary since the last other frontier, and drops records after a rollback boundary", () => {
    expect(choiceFor(records, "liv_2")?.plannedAt).toBe(5);
    expect(choiceSince(records, "liv_3")).toBe(5);
    expect(choiceSince([], "liv_1")).toBe(-1);
    expect(dropChoicesAfter(records, 5).map((record) => record.frontierId)).toEqual(["liv_1", "liv_2"]);
  });

  it("keeps the last 3 for the repeat penalty when compacting", () => {
    const more = [...records, chooseCandidate(input({ frontierId: "liv_4", plannedAt: 11 }))];
    expect(retainChoices(more, 20, () => false).map((record) => record.frontierId)).toEqual(["liv_2", "liv_3", "liv_4"]);
  });

  it("survives a save and reload", () => {
    const choice = chooseCandidate(input({ sources: sources({ consequences: [playerAct], afterPeak: true }) }));
    const living = sanitizeLivingState(JSON.parse(JSON.stringify({ folded: [], ops: [], proposals: [], choices: [choice, { frontierId: 3 }] })));
    expect(living?.choices).toEqual([choice]);
  });

  it("withholds a frozen candidate that names someone now unknown or restates a secret", () => {
    const choice = chooseCandidate(input({ sources: sources({ relationships: [trust] }) }));
    expect(choiceShown(choice, [], same)?.kind).toBe("relationship");
    expect(choiceShown(choice, ["Maren"], same)).toBeNull();
    expect(choiceShown(choice, [], (text) => text.replace("trust", ""))).toBeNull();
  });
});

const fixture = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(process.cwd(), "test/fixtures", `${name}.story.json`), "utf8"));

const promptInput = (patch: Partial<DirectorInput> = {}): DirectorInput => ({
  title: "Lantern Coast", premise: "Lanterns go out.", cast: [{ name: "Maren" }], path: ["The opening"], frontier: { id: "liv_1", name: "The Cold Quay", objective: "The quay waits." },
  canon: "", openThreads: ["the dark lanterns"], resolvedThreads: [], plans: [], refused: null, qualities: [],
  tension: { suggested: "stirring", current: "calm" }, chapter: { number: 1, anchorsIn: 1, size: [2, 3], mayClose: false }, ending: { finalAllowed: false, finalRequired: false }, ...patch,
});

describe("v3.0 51 prompt and guard", () => {
  it("prompt golden: the chosen candidate is one line, and no choice leaves the prompt unchanged", () => {
    const base = renderDirectorPrompt(promptInput());
    const chosen = renderDirectorPrompt(promptInput({ choice: { id: "w1", text: "Maren's trust toward the player rose by 3 steps" } }));
    expect(chosen.split("\n").filter((line) => !base.split("\n").includes(line))).toEqual([
      `What the world answers now (candidate w1): Maren's trust toward the player rose by 3 steps. Write the next turning point as the world's answer to this, `
        + `as world pressure, never as the player's act. Add "candidate": "w1" to your JSON.`,
    ]);
    expect(renderDirectorPrompt(promptInput({ choice: undefined }))).toBe(base);
  });

  it("with a scene signal, says the signal changes how the answer arrives, not which", () => {
    const prompt = renderDirectorPrompt(promptInput({
      choice: { id: "w2", text: "the lower street floods" }, sceneTest: { applied: "altered", expected: { from: "The Cold Quay", thread: null } },
    }));
    expect(prompt.indexOf(candidateLine({ id: "w2", text: "the lower street floods" }))).toBeLessThan(prompt.indexOf("Scene signal: altered"));
    expect(prompt).toContain(CHOICE_WITH_SCENE);
  });

  it("checkDirectorOps refuses a draft for another candidate, or none, and accepts the right one", () => {
    const raw = fixture("living-premise");
    const story = parseStoryOrThrow(raw) as NormalizedStory;
    const frontierId = "liv_open";
    const reply = (candidate?: string) => JSON.stringify({
      name: "The Cold Quay", objective: "The tide brings a sign to the quay.", tension: "stirring", snapshot: {}, opens_when: { new: { key: "sign_seen", rubric: "Has the sign been seen?" } },
      new_qualities: [], builds_on: null, new_chapter: false, final: false, reason: "r", ...(candidate ? { candidate } : {}),
    });
    const check = (candidate?: string) => {
      const parsed = parseDirectorDraft(reply(candidate), story);
      if (!parsed.ok) throw new Error(parsed.issues.join("; "));
      const built = buildDirectorOps(story, frontierId, parsed.draft, planChapter(story, frontierId, { sealsOn: true, final: false, newChapter: false }));
      return checkDirectorOps({ raw, story, frontierId, ops: built.ops, values: {}, latched: {}, candidate: { expected: "w1", answer: parsed.draft.candidate } }).issues;
    };
    expect(check("w1")).toEqual([]);
    expect(check("w2")).toEqual(["the draft answers candidate 'w2', but the world answers 'w1' now"]);
    expect(check()).toEqual([`the draft must name the candidate it answers ("candidate": "w1")`]);
    expect(candidateIssues(undefined)).toEqual([]);
  });
});
